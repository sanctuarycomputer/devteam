// Stacked tickets (the owner, 2026-12-03: build on work that hasn't passed their check), from the
// finals at ded557d4: the content rule is by content, not path (a declined base's file moved or
// copied, text or binary, is still its content), a chmod is content too, a quoted name with a space
// is read by its name, a base head the kit names but the clone lacks fails closed, and the pool
// record counts a stacked-ready ticket as idle-capacity does. Run with TMUX unset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleet } from './lib/stack-fleet.mjs';
import { write } from './lib/kit.mjs';

const B = 'b-01-base';
const T = 's-02-stacked';
const R8 = 'r-08-replace';
const FIX = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures/box-health/pool-record');
// memory never holds idle-capacity back: a roomy meminfo, and no cgroup
const MEM = { DEVTEAM_MEMINFO: path.join(FIX, 'meminfo'), DEVTEAM_CGROUP: path.join(FIX, 'no-cgroup') };

// The base finished and asked about, the stacked ticket started on it; then the owner's no, the base
// superseded by one that merges, and the ticket unstacked: what it lands is all that is left to check.
function declined(S, files) {
  const { F } = S;
  const base = S.branch(B, 'origin/main', files);
  S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
  S.approve(B);
  S.madeStacked(T, B, base);
  S.branch(T, base, { 'web/s/y.js': 'y\n' });
  S.approve(T);
  const no = S.ask(B);
  S.pick(no, 'Still broken');
  F.sup(['ticket', 'add', R8, '--json', JSON.stringify({ title: R8, feature: 'stk', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SK-S1'], depends_on: [], touches: ['web/r/**'], done_when: ['its test passes in CI'] })]);
  F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: R8 })]);
  F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [R8], touches: ['web/a/**', 'web/s/**', 'docs/devteam/project/tickets/**'] })]);
  S.branch(R8, 'origin/main', { 'web/r/r.js': 'r\n' });
  S.approve(R8);
  F.sup(['merge', R8, '--no-gates']);
  S.unstack(T, no);
  return base;
}
// The ticket's branch remade on main with its tree at `paths` as `from` has them: its own commits alone
// on main, as the advice says, carrying whatever it moved or copied of the base.
function alone(S, from, paths) {
  const { F } = S;
  const w = S.wts[T];
  F.g(['fetch', '-q', 'origin'], w);
  F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
  F.g(['checkout', from, '--', ...paths], w);
  F.g(['commit', '-qm', `${T}: its own work`], w);
  F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
  S.finalReview(T, 'APPROVE', 2);
}

test('a declined base\'s file moved or copied elsewhere by the stacked ticket, text or binary, never lands', () => {
  const S = fleet('stack-moved');
  const { F } = S;
  try {
    const bytes = Buffer.from([0, 1, 2, 3, 255, 0, 10, 0, 9]);
    // a line main already has in another file is no one's content: the base's import of it is not
    const IMP = 'import { thing } from "lib";';
    // main has it indented and spaced its own way: the same line as normLine reads it
    write(path.join(F.old, 'web/c/common.js'), `export function common() {\n    ${IMP.replace(' from', '   from')}\n}\n`);
    F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'common'], F.old); F.g(['push', '-q', 'origin', 'HEAD:main'], F.old); F.g(['fetch', '-q', 'origin'], F.old);
    // the base's spec says what the owner checks; the ticket's own spec may quote it (records, not code)
    const WHY = 'The owner checks the mini player with the screen locked.';
    declined(S, { 'web/a/x.js': `${IMP}\nexport const answer = 42;\n`, [`docs/devteam/project/tickets/${B}/spec.md`]: `# spec\n\n${WHY}\n` });
    // the base's binary too, on its branch: a later head of the base
    const wb = S.wts[B];
    fs.writeFileSync(path.join(wb, 'web/a/img.bin'), bytes);
    F.g(['add', '-A'], wb); F.g(['commit', '-qm', 'an image'], wb); F.g(['push', '-q', 'origin', `ticket/${B}`], wb);
    // the ticket takes the base's head in, moves its file and its image, and copies the file
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    F.g(['merge', '-q', '--no-edit', `origin/ticket/${B}`], w);
    F.g(['mv', 'web/a/x.js', 'web/s/moved.js'], w);
    F.g(['mv', 'web/a/img.bin', 'web/s/img.bin'], w);
    fs.copyFileSync(path.join(w, 'web/s/moved.js'), path.join(w, 'web/s/copy.js'));
    F.g(['add', '-A'], w); F.g(['commit', '-qm', 'moved and copied'], w);
    const moved = F.g(['rev-parse', 'HEAD'], w);
    alone(S, moved, ['web/s', `docs/devteam/project/tickets/${T}`]);
    assert.equal(F.g(['ls-tree', '--name-only', '-r', `ticket/${T}`, '--', 'web/a'], w), '', 'none of the base\'s paths left');
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0, 'refused: what it moved or copied is the declined base\'s content');
    assert.match(S.said(r), /web\/s\/img\.bin \(its bytes\)/, 'the moved binary, by its bytes');
    assert.match(S.said(r), /web\/s\/copy\.js: \+"export const answer = 42;"/, 'the copied text');
    assert.match(S.said(r), /web\/s\/moved\.js: \+"export const answer = 42;"/, 'the moved text');
    assert.match(S.said(r), /needs a fresh full final review/, 'refused until a fresh Stack-check review quotes each line');
    // written another way, and the image dropped: it lands
    write(path.join(w, 'web/s/moved.js'), `${IMP}\nexport const answer = 6 * 7;\n`);
    write(path.join(w, 'web/s/copy.js'), `${IMP}\nexport const answer = 6 * 7;\n`);
    F.g(['rm', '-q', 'web/s/img.bin'], w);
    write(path.join(w, `docs/devteam/project/tickets/${T}/spec.md`), `# spec\n\nBuilt on ${B}. ${WHY}\n${WHY}\n`);
    F.g(['add', '-A'], w); F.g(['commit', '-qm', 'its own lines'], w); F.g(['push', '-q', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 3, B);
    assert.deepEqual(S.findings(T), []);
    const m = S.merge(T);
    assert.equal(m.status, 0, S.said(m));
  } finally { F.done(); }
});

test('a declined base\'s chmod, and its change to a quoted name with a space, never land through the ticket', () => {
  const S = fleet('stack-mode');
  const { F } = S;
  try {
    const Q = 'web/a/my "q" f.js';
    write(path.join(F.old, 'web/a/run.sh'), 'echo run\n');
    write(path.join(F.old, Q), 'keep this line\n');
    F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'two files'], F.old); F.g(['push', '-q', 'origin', 'HEAD:main'], F.old); F.g(['fetch', '-q', 'origin'], F.old);
    declined(S, { 'web/a/x.js': 'base work here\n', [Q]: '' });
    const wb = S.wts[B];
    fs.chmodSync(path.join(wb, 'web/a/run.sh'), 0o755); F.g(['add', '-A'], wb); F.g(['commit', '-qm', 'make it runnable'], wb); F.g(['push', '-q', 'origin', `ticket/${B}`], wb);
    // the ticket makes the same chmod, and the same cut, on its own
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    const had = F.g(['rev-parse', 'HEAD'], w);
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    F.g(['checkout', had, '--', `docs/devteam/project/tickets/${T}`], w);
    write(path.join(w, 'web/s/y.js'), 'y\n');
    write(path.join(w, Q), '');
    fs.chmodSync(path.join(w, 'web/a/run.sh'), 0o755);
    F.g(['add', '-A'], w);
    F.g(['commit', '-qm', `${T}: its own work`], w); F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 2);
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /web\/a\/run\.sh \(mode 100755\)/, 'the chmod alone is the base\'s content');
    assert.match(S.said(r), /web\/a\/my "q" f\.js: -"keep this line"/, 'a name git quotes and ends in a tab is read by its name');
  } finally { F.done(); }
});

test('a declined function moved into a class, with CRLF endings or trailing spaces, and other bytes on its binary, never land', () => {
  const S = fleet('stack-norm');
  const { F } = S;
  try {
    const FN = 'export function total(xs) {\n  return xs.reduce((sum, x) => sum + x * 2, 0);\n}\n';
    // a line main has, that the base only reindents: whitespace is no content, so not the base's
    write(path.join(F.old, 'web/a/keep.js'), '  keepGoing();\n');
    // and a line main's file has that the base adds again, indented its own way: main's, not the base's
    write(path.join(F.old, 'web/a/twice.js'), 'function go() {\n  keepGoing();\n}\n');
    F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'keep'], F.old); F.g(['push', '-q', 'origin', 'HEAD:main'], F.old); F.g(['fetch', '-q', 'origin'], F.old);
    declined(S, { 'web/a/fn.js': FN, 'web/a/keep.js': '      keepGoing();\n', 'web/a/twice.js': 'function go() {\n  keepGoing();\n}\n    keepGoing();\n' });
    const wb = S.wts[B];
    fs.writeFileSync(path.join(wb, 'web/a/logo.bin'), Buffer.from([0, 9, 8, 7, 0, 1]));
    F.g(['add', '-A'], wb); F.g(['commit', '-qm', 'a logo'], wb); F.g(['push', '-q', 'origin', `ticket/${B}`], wb);
    // the ticket's own branch on main: the function reindented into a class, with CRLF, with trailing
    // spaces, and its own bytes at the base's binary path
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    const had = F.g(['rev-parse', 'HEAD'], w);
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    F.g(['checkout', had, '--', `docs/devteam/project/tickets/${T}`], w);
    write(path.join(w, 'web/s/a.js'), `export class Cart {\n    total(xs) {\n        return xs.reduce((sum,  x) => sum + x * 2, 0);\n    }\n}\n`);
    write(path.join(w, 'web/s/b.js'), FN.replace(/\n/g, '\r\n'));
    write(path.join(w, 'web/s/c.js'), FN.replace(/\n/g, '   \n'));
    write(path.join(w, 'web/a/keep.js'), '      keepGoing();\n');
    write(path.join(w, 'web/a/twice.js'), 'function go() {\n  keepGoing();\n}\n    keepGoing();\n');
    fs.mkdirSync(path.join(w, 'web/a'), { recursive: true });
    fs.writeFileSync(path.join(w, 'web/a/logo.bin'), Buffer.from([0, 5, 5, 5, 0, 1]));
    F.g(['add', '-A'], w); F.g(['commit', '-qm', `${T}: its own work`], w); F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 2, B);
    let r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /web\/a\/logo\.bin \(a binary b-01-base changed\)/, 'other bytes at a binary path the base changed: closed');
    assert.match(S.said(r), /web\/s\/a\.js: \+"return xs\.reduce\(\(sum, x\) => sum \+ x \* 2, 0\);"/, 'reindented, with its spacing changed');
    assert.match(S.said(r), /web\/s\/b\.js: \+"export function total\(xs\) \{"/, 'CRLF');
    // the trailing-space copy alone
    F.g(['rm', '-q', 'web/s/a.js', 'web/s/b.js', 'web/a/logo.bin'], w); F.g(['commit', '-qm', 'two out'], w); F.g(['push', '-q', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 3, B);
    r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /web\/s\/c\.js: \+"export function total\(xs\) \{"/, 'trailing spaces');
    assert.doesNotMatch(S.said(r), /keep\.js|twice\.js/, 'the same reindent, or a line main has spaced another way, carries nothing of the base');
  } finally { F.done(); }
});

test('a base head the kit names but this clone lacks fails the content rule closed', () => {
  const S = fleet('stack-missing');
  const { F } = S;
  try {
    const base = S.branch(B, 'origin/main', { 'web/a/x.js': 'base work\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    const q = S.ask(B);
    // stacked on a head no clone has (a lost push): nothing it held can be checked
    const gone = 'f'.repeat(40);
    S.madeStacked(T, B, gone);
    S.branch(T, base, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    S.pick(q, 'Still broken');
    S.unstack(T, q);
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), new RegExp(`${B}'s head ${gone.slice(0, 12)} is not in this clone, so what it would land of ${B} can't be checked`));
  } finally { F.done(); }
});

test('the pool record counts a stacked-ready ticket, as idle-capacity does', () => {
  const S = fleet('stack-pool');
  const { F } = S;
  try {
    S.branch(B, 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    const pool = () => JSON.parse(fs.readFileSync(path.join(F.old, 'docs/devteam/run/cache/pool.json'), 'utf8')).ready;
    const idle = () => { const f = JSON.parse(F.sup(['metrics', '--json'], MEM)).findings.find((x) => x.kind === 'idle-capacity' && /^\d+ ready$/.test(x.subject)); return f ? Number(f.subject.split(' ')[0]) : 0; };
    const before = idle();
    assert.equal(pool(), before);
    S.ask(B);
    assert.equal(S.row(T)?.mode, 'stacked');
    const after = idle();
    assert.equal(after, before + 1, 'idle-capacity counts the stacked ticket');
    assert.equal(pool(), after, 'and so does the pool record');
    // a question on the base whose recommendation is not one of its choices has no pass: no stack
    F.sup(['ask', '--kind', 'owner-action', '--ticket', B, '--stake', '2', '--urgency', '2', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--recommendation', 'Maybe', '--question', 'Does the new list feel right on your phone?']);
    assert.equal(S.row(T), null, 'a recommendation that is not one of its choices: never stacked on');
  } finally { F.done(); }
});
