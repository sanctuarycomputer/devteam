// check-pr --approved holds a chore's governance/ and process/ files to the owner answer's class, as
// merge does (kit-1658; merge's check is kit-1534's, kitFileClass). One table: each case is a chore,
// an answer, and whether it lands; check-pr --approved and merge --dry-run --approved must agree on
// it, exit and words. Bare check-pr is unchanged: merge stays the wall, and a forge's CI runs
// check-pr bare.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { oldLayout } from './lib/old-layout.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const GOV = 'docs/devteam/governance/quality.md';
const PROC = 'docs/devteam/process/worker.md';
const CODE = 'docs/devteam/scripts/kit-1658-note.txt'; // a new kit file of no class
const STORE = 'docs/devteam/secrets.enc.yaml'; // an encrypted store under the kit path

let F;
// in the split tree the kit is the launcher, and every sync here would be a launcher sync that must pin its tag:
// the fleet's main gets an old-layout kit, as these tests mean (kit-1859's helper); at the source nothing changes
before(() => {
  F = fleetFixture('cp-kit-class');
  if (oldLayout(F.old) !== null) {
    F.g(['commit', '-qam', 'an old-layout kit'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
  }
});
after(() => F?.done());

// settings.md's json block with upstream_base (or another key) set, in a checkout
function setBase(dir, value, key = 'upstream_base') {
  const sf = path.join(dir, 'docs/devteam/project/settings.md');
  const txt = cliRead(fs.readFileSync, fs, sf, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify({ ...JSON.parse(m[1]), [key]: value }, null, 2)));
}
// a chore PR off main changing these files (upstream_base set: a sync that adopts a release, or not)
function chore(slug, files, { upstreamBase } = {}) {
  const { old, g } = F;
  const w = path.join(old, '.worktrees', `chore-${slug}`);
  g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, 'origin/main'], old);
  for (const f of files) write(path.join(w, f), `${slug} changed this.\n`);
  if (upstreamBase) setBase(w, upstreamBase);
  g(['add', '-A'], w);
  g(['commit', '-qm', slug], w);
  g(['push', '-q', 'origin', `chore-${slug}`], w);
  write(path.join(old, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: x\n\n## One-way doors\n\nNone.\n`);
}
let n = 0;
// release-scope is no owner-only class: it is asked below its rung, waiting for the owner
const reasons = (cls) => (cls === 'release-scope' ? ['--reasons', 'below-rung', '--no-default', 'the test waits for the owner'] : ['--reasons', 'owner-only']);
const answer = (cls, reply = 'yes') => { const q = F.ok(F.old, ['ask', '--question', `Land it? (${++n})`, '--recommendation', 'yes', '--class', cls, ...reasons(cls)], SUP); F.ok(F.old, ['answer', q, reply]); return q; };
// a secrets question the owner answered Posted, with the store marked posted (as approvals.test.mjs)
const posted = () => {
  const q = F.ok(F.old, ['ask', '--kind', 'owner-action', '--question', `Post the key (${++n})`, '--secrets', JSON.stringify([{ name: 'KEY', sink: `sops:${STORE}:api.token` }])], SUP);
  F.ok(F.old, ['answer', q, 'Posted 1 secret']);
  fs.appendFileSync(path.join(F.old, 'docs/devteam/run/log', `owner-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, id: q, type: 'question', op: 'set', at: new Date().toISOString(), by: 'owner', secrets_posted: [{ name: 'KEY' }] })}\n`);
  return q;
};
const said = (r) => ({ status: r.status, text: `${r.out}\n${r.err}` });
const merge = (slug, ...extra) => said(F.run(F.old, ['merge', '--chore', slug, '--dry-run', ...extra], SUP));
const checkPr = (slug, ...extra) => said(F.run(F.old, ['check-pr', '--head-ref', `chore-${slug}`, '--sha', `origin/chore-${slug}`, '--title', `chore-${slug}: x`, '--body-file', path.join(F.old, `docs/devteam/run/pr/chore-${slug}.md`), ...extra], SUP));
// the kit-class refusal line, as either command words it (its fail: prefix aside), or null
const kitLine = (text) => /changes kit files[^\n]*/.exec(text)?.[0] ?? null;
const kitLines = (text) => text.match(/changes kit files/g)?.length ?? 0;
const govWords = (cls) => (q) => `changes kit files ${GOV} (governance-edit); that needs the owner's answer in a governance-edit question, and ${q} is ${cls}`;
const SPLIT = () => `changes kit files of two or more classes: ${GOV} (governance-edit), ${PROC} (process-edit); one answer covers one class, so split this into one PR per class (governance-edit, process-edit), each with the owner's answer of its class`;

// one chore through both commands under one answer: the same exit, the same kit-class line, once each
function agree({ name, files, cls, lands, words, upstreamBase, ask = () => answer(cls) }) {
  chore(name, files, { upstreamBase });
  const q = ask();
  const m = merge(name, '--approved', q);
  const c = checkPr(name, '--approved', q);
  assert.equal(m.status === 0, lands, `merge ${lands ? 'lands' : 'refuses'} it:\n${m.text.slice(-800)}`);
  assert.equal(c.status === 0, lands, `check-pr --approved ${lands ? 'passes' : 'refuses'} it, as merge does:\n${c.text.slice(-800)}`);
  assert.equal(kitLine(c.text), kitLine(m.text), 'check-pr words the kit-class refusal as merge does');
  if (words) assert.equal(kitLine(m.text), words(q), 'the refusal names the files, their classes and the answer');
  // once each: merge holds its own answer, so check-pr's reading never doubles merge's line
  assert.deepEqual([m.text, c.text].map(kitLines), lands ? [0, 0] : [1, 1], 'each command says it once');
}

const CASES = [
  { name: 'gov-wrong', files: [GOV], cls: 'gate-change', lands: false, words: govWords('gate-change') },
  { name: 'gov-right', files: [GOV], cls: 'governance-edit', lands: true },
  { name: 'proc-wrong', files: [PROC], cls: 'governance-edit', lands: false, words: (q) => `changes kit files ${PROC} (process-edit); that needs the owner's answer in a process-edit question, and ${q} is governance-edit` },
  { name: 'proc-right', files: [PROC], cls: 'process-edit', lands: true },
  { name: 'plain-any', files: [CODE], cls: 'gate-change', lands: true },
  { name: 'gov-plain-wrong', files: [GOV, CODE], cls: 'gate-change', lands: false, words: govWords('gate-change') },
  { name: 'both', files: [GOV, PROC], cls: 'governance-edit', lands: false, words: SPLIT },
  { name: 'gov-nonkit', files: [GOV], cls: 'release-scope', lands: false, words: (q) => `changes kit files (${GOV}); that needs the owner's answer in a governance-edit, process-edit, gate-change question, and ${q} is release-scope` },
  // merge's kit adoption: one that moves upstream_base to a release lands every class under one answer;
  // a sync's name alone, or a value that is no release, adopts nothing (kit-1534 S7, S10)
  { name: 'devteam-sync-v9-0-0', files: [GOV, PROC, CODE], cls: 'gate-change', lands: true, upstreamBase: 'v9.0.0' },
  { name: 'devteam-sync-v9-1-0', files: [GOV], cls: 'gate-change', lands: false, words: govWords('gate-change') },
  { name: 'odd-base', files: [GOV, PROC], cls: 'gate-change', lands: false, words: SPLIT, upstreamBase: 'latest' },
  // a secret chore's posted store is no kit change; a governance/ file beside it still is
  { name: 'secret-store', files: [STORE], lands: true, ask: posted },
  { name: 'secret-gov', files: [STORE, GOV], lands: false, ask: posted },
];

for (const c of CASES) {
  test(`K-${c.name}: check-pr --approved and merge agree on ${c.files.map((f) => path.basename(f)).join(' + ')}${c.upstreamBase ? ` (upstream_base ${c.upstreamBase})` : ''} under ${c.cls ? `a ${c.cls}` : 'a posted secrets'} answer (${c.lands ? 'lands' : 'refused'})`, () => agree(c));
}

// an answer that approves nothing stops both commands on this chore, each naming itself and saying why
function stops(name, q) {
  const [m, c] = [merge(name, '--approved', q), checkPr(name, '--approved', q)];
  const why = (t, who) => new RegExp(`${who} --approved: (${q} [^\\n]*)`).exec(t)?.[1] ?? null;
  assert.notEqual(m.status, 0, m.text.slice(-800));
  assert.notEqual(c.status, 0, `check-pr --approved stops on it, as merge does:\n${c.text.slice(-800)}`);
  assert.ok(why(m.text, 'merge'), `merge says why: ${m.text.slice(-800)}`);
  assert.equal(why(c.text, 'check-pr'), why(m.text, 'merge'), 'check-pr says what merge says, naming itself');
}

test('K-unusable: an answer that approves nothing stops both, each naming itself and saying why', () => {
  chore('unusable', [GOV]);
  stops('unusable', answer('governance-edit', 'no'));
});

// kit-1905: merge reads the answer whatever the chore changes, so check-pr does too. The yes is of no
// kit class: with no kit file, the answer's class is not held
for (const [name, file] of [['no-kit', 'outside.txt'], ['project-only', 'docs/devteam/project/designs/kit-1905-note.md']]) {
  test(`K-${name}: a chore that changes only ${file}, no kit file, is stopped by a No in both, and passes both under a Yes`, () => {
    chore(name, [file]);
    stops(name, answer('release-scope', 'no'));
    const yes = answer('release-scope');
    for (const [who, r] of [['merge', merge(name, '--approved', yes)], ['check-pr', checkPr(name, '--approved', yes)]]) assert.equal(r.status, 0, `${who} --approved passes it under a Yes:\n${r.text.slice(-800)}`);
  });
}

test('K-bare: bare check-pr on a wrong-class chore is unchanged: no kit-class line, exit 0', () => {
  chore('bare', [GOV]);
  const c = checkPr('bare');
  assert.equal(c.status, 0, c.text.slice(-800));
  assert.equal(kitLine(c.text), null);
});

// after the table: it moves main's upstream_base, which the chores above read without one
test('K-kept-base: a chore that keeps the release main already names adopts nothing, in both (kit-1534 S8)', () => {
  setBase(F.old, 'v9.2.0');
  F.g(['commit', '-qam', 'main names v9.2.0'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  agree({ name: 'kept-base', files: [GOV, PROC], cls: 'gate-change', lands: false, words: SPLIT, upstreamBase: 'v9.2.0' });
});

// after the rest: the owner's standing rule it adds would approve any devteam-sync- chore above that matched
test('K-standing-sync: an upstream file copied verbatim lands under the standing sync rule whatever the answer\'s class, in both; one that is not upstream\'s does not', () => {
  const up = path.join(F.base, 'upstream');
  fs.mkdirSync(up);
  F.g(['init', '-q', '-b', 'main'], up);
  write(path.join(up, GOV), 'devteam-sync-v9-5-0 changed this.\n'); // what chore() writes for that slug
  F.g(['add', '-A'], up);
  F.g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'release'], up);
  F.g(['tag', 'v9.5.0'], up);
  F.g(['tag', 'v9.6.0'], up);
  setBase(F.old, up, 'upstream_repo');
  F.g(['commit', '-qam', 'main names its upstream'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const rule = F.ok(F.old, ['ask', '--question', 'Adopt upstream releases without asking each time?', '--class', 'process-edit', '--reasons', 'owner-only', '--recommendation', 'yes', '--rule-scope', 'chore:devteam-sync'], SUP);
  F.ok(F.old, ['answer', rule, 'yes', '--rule', 'adopt upstream devteam releases as they ship']);
  agree({ name: 'devteam-sync-v9-5-0', files: [GOV], cls: 'gate-change', lands: true });
  agree({ name: 'devteam-sync-v9-6-0', files: [GOV], cls: 'gate-change', lands: false, words: govWords('gate-change') });
});
