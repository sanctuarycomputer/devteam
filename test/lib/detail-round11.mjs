// What the detail-question tests of rounds 11 and 12 share (PR #961): a console ticket ready to merge,
// a fake clock, and the fixture's commands, findings and outcomes. Moved out of
// detail-questions.round11.test.mjs in round 12 (X F6), when that file was split.
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { json, review, write } from './kit.mjs';
export const SUP = { DEVTEAM_ROLE: 'supervisor' };
export const RATE = ['--stake', '1', '--urgency', '1'];
export const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';
export const MIN = 60000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

// A console ticket ready to merge (detail-questions.round8.test.mjs).
export function ready(F, id) {
  F.ticket(id);
  const w = path.join(F.old, '.worktrees', id);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
  const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
  write(path.join(tdir, 'spec.md'), '# spec\n');
  write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
  write(path.join(tdir, 'verification.md'), VERIF);
  write(path.join(w, `src/${id}.js`), `${id}\n`);
  F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: work`], w);
  write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', F.g(['rev-parse', 'HEAD'], w)));
  F.g(['add', '-A'], w); F.g(['commit', '-qm', 'review'], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w);
  F.okIn(F.old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
  F.okIn(F.old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
  write(path.join(F.old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n\n## Details\n\nA detail.\n`);
}

// A fake clock: a process started with it runs DT_TEST_CLOCK_MS ahead (or behind, when negative).
export function clocked(F) {
  const clock = path.join(F.base, 'clock.mjs');
  write(clock, `const off = Number(process.env.DT_TEST_CLOCK_MS) || 0;
if (off) {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); }
    static now() { return Real.now() + off; }
  };
}
`);
  return (ms, args, role = {}) => {
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(clock).href, F.kitDT, ...args], { cwd: F.old, env: { ...F.env(role), DT_TEST_CLOCK_MS: String(ms) }, encoding: 'utf8' });
    return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
  };
}

// What every scenario here uses: the fixture's commands, findings and outcomes, and a few questions.
export function kit(F) {
  const { old, okIn, runIn } = F;
  const at = clocked(F);
  const okAt = (ms, args, role = SUP) => { const r = at(ms, args, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
  const k = {
    at, okAt,
    owner: (args) => okIn(old, args),
    sup: (args) => okIn(old, args, SUP),
    dq: (q, args = []) => runIn(old, ['detail', q, ...args], SUP),
    dqAt: (ms, q, args = []) => at(ms, ['detail', q, ...args], SUP),
    findingsAt: (ms = 0) => json(okAt(ms, ['metrics', '--json'])).findings,
    dataAt: (ms = 0) => json(okAt(ms, ['dashboard-data'], {})),
    view: (q) => json(okIn(old, ['questions', '--all', '--json'], SUP)).find((x) => x.id === q),
    refused: (r, re, what) => { assert.notEqual(r.status, 0, `${what}: refused`); assert.match(r.err, re, `${what}: ${r.err}`); },
    thread: (q, title) => okIn(old, ['thread', 'new', title, '--subject', JSON.stringify({ kind: 'item', ref: `question:${q}` })]).split('\n')[0],
    say: (t, words) => okIn(old, ['thread', 'say', t, words]).split('\n')[0],
  };
  k.findings = () => k.findingsAt(0);
  k.fu = (q, fs2 = k.findings()) => fs2.find((f) => f.kind === 'detail-follow-up' && f.subject === q);
  k.look = (q, fs2 = k.findings()) => fs2.find((f) => f.kind === 'detail-reading-check' && f.subject === q);
  // every detail finding on q above low: what "cleared" means here (a low one is observed once, or
  // clears itself: the second look, and work on its way)
  k.above = (q, fs2 = k.findings()) => fs2.filter((f) => ['detail-follow-up', 'detail-reading-check', 'owner-question-waiting'].includes(f.kind) && f.subject === q && f.severity !== 'low');
  k.outcomeIn = (d, q) => d.ooda.answered.find((x) => x.id === q)?.detail_outcome;
  k.outcome = (q) => k.outcomeIn(k.dataAt(0), q);
  let n = 0;
  k.saveStore = (t, ms = null) => {
    const args = ['ask', ...RATE, '--detail', '--ticket', t, '--question', `Should save button ${n++} read "Save" or "Store"?`, '--recommendation', 'Save', '--options', 'Save', 'Store'];
    return ms == null ? k.sup(args).trim() : okAt(ms, args).trim();
  };
  k.saved = (t) => k.sup(['ask', ...RATE, '--detail', '--ticket', t, '--question', `Can toast ${n++} read "Saved"?`, '--recommendation', 'Saved']).trim();
  // a goal the owner can park, with a feature and a ticket on it
  k.parkable = (title, feature, ticket) => {
    const O = k.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', `where ${title} came from`]).split('\n')[0].trim();
    const G = k.sup(['goal', 'add', '--title', title, '--outcome', 'it works', '--priority', '1', '--from', O]).trim();
    k.sup(['feature', 'add', feature, '--json', JSON.stringify({ title: feature, goals: [G], stories: [{ id: `${feature.toUpperCase()}-S1`, text: 'x', release: 'v1.0.0' }] })]);
    k.sup(['ticket', 'add', ticket, '--json', JSON.stringify({ title: ticket, feature, component: 'console', kind: 'build', size: 'S', risk: 'normal', serves: [`${feature.toUpperCase()}-S1`], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
    return G;
  };
  // a hold that stops a stale carrier (round 11: "stop it"), on the kit's own clock
  k.hold = (t, ms = 0) => okAt(ms, ['ticket', 'hold', t, '--reason', 'the owner dropped Store', '--for', 'external:the owner dropped what it carries', '--until', new Date(Date.now() + ms + 7 * DAY).toISOString().slice(0, 10)]);
  return k;
}
