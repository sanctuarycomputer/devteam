// Private artifacts (supervisor.md, Artifacts: Private): "private": true in artifact.json is a page
// that is never published, whatever its title. artifact check refuses one the log records as
// published; the kit's manifest refuses it (so the gateway never gets one); clearing the flag is
// the owner's, as an owner setting is: check-pr and merge refuse it without the owner's yes to a
// governance-edit question whose change is exactly that clearing, used once; moving or copying a
// private page into a non-private artifact is a clearing too. An older kit refuses the key outright.
// The gateway's side is test/artifact-private.gateway.test.mjs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import module from 'node:module';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { fleetFixture, kit, write, line, gitShim } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';
import { editKitAll, kitFileOf } from './lib/kit-line.mjs';
// kit-1958: a case that reads the app's .ts through node:module's stripTypeScriptTypes skips on Node 18 and 20,
// which lack it, as test/apps-data-later.test.mjs does; on 22 and later a missing one fails the case
const NO_STRIP = Number(process.versions.node.split('.')[0]) < 22 ? 'Node 18 and 20 have no node:module stripTypeScriptTypes to read the app\'s .ts with' : false;

// nothing here writes under the real ~/.devteam: the kits under test get a scratch HOME
const scratchHome = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-private-home-'));
process.env.HOME = scratchHome;
after(() => fs.rmSync(scratchHome, { recursive: true, force: true }));
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const ARTS = 'docs/devteam/project/artifacts';
const page = '<!doctype html><p>internal numbers';
const manifest = (o = {}) => `${JSON.stringify({ v: 1, title: 'PRIVATE: the margins', summary: 'Margins by client', by: 'supervisor', private: true, ...o }, null, 2)}\n`;
const draw = (dir, slug, o) => { write(path.join(dir, ARTS, slug, 'index.html'), page); write(path.join(dir, ARTS, slug, 'artifact.json'), manifest(o)); };
const said = (r) => `${r.out}\n${r.err}`;
const refused = (r, re) => { assert.notEqual(r.status, 0, said(r)); assert.match(said(r), re); };
// main with these artifacts on it, pushed
function landed(F, arts) {
  for (const [slug, o] of Object.entries(arts)) draw(F.old, slug, o);
  F.g(['add', '-A'], F.old);
  F.g(['commit', '-qm', 'artifacts'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
}
// A chore branch off origin/main whose edit is fn(worktree), pushed, with its PR body.
function chore(F, slug, fn, from = 'origin/main') {
  const w = path.join(F.old, '.worktrees', `chore-${slug}`);
  F.g(['fetch', '-q', 'origin'], F.old);
  F.g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, from], F.old);
  fn(w);
  F.g(['add', '-A'], w);
  F.g(['commit', '-qm', slug], w);
  F.g(['push', '-q', 'origin', `chore-${slug}`], w);
  F.g(['worktree', 'remove', '--force', w], F.old);
  write(path.join(F.old, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: x\n\n## One-way doors\n\nNone.\n`);
}
const notPrivate = (title) => ({ title, private: undefined });
// a governance-edit question, as merge reads it: clearing has --change {"artifacts":{"<slug>":{"private":false}}}
const asker = (F) => (q, extra = []) => /q-\d+-\d+-supervisor/.exec(F.ok(F.old, ['ask', '--class', 'governance-edit', '--question', q, '--recommendation', 'Yes', '--options', 'Yes', 'No', ...extra], SUP))[0];
// a copy is refused outright, naming the file it lands in and the private file it copies, the way out first
const copied = (src, dest) => new RegExp(`${ARTS}/${dest}: holds (a copy of|most of the lines of) ${ARTS}/${src}, which is private, in ${dest.split('/')[0]}, which isn't private where this lands, and no answer lands a copy\\. Remove or change those lines \\(or that file\\) here; or take them out of ${ARTS}/${src} first, in a PR of its own`);
const clears = (slug) => ['--change', JSON.stringify({ artifacts: { [slug]: { private: false } } })];

test('artifact check: a private artifact\'s title is ordinary, private is a boolean, and none is published', () => {
  const F = fleetFixture('private-check');
  try {
    const check = (slug) => F.run(F.old, ['artifact', 'check', slug]);
    draw(F.old, 'margins');
    assert.equal(check('margins').status, 0, said(check('margins')));
    // no PRIVATE marker in the title is asked for: every artifact is unpublished until the owner publishes it
    draw(F.old, 'untitled', { title: 'The margins' });
    assert.equal(check('untitled').status, 0, said(check('untitled')));
    draw(F.old, 'lowercase', { title: 'private: the margins' });
    assert.equal(check('lowercase').status, 0, said(check('lowercase')));
    draw(F.old, 'stringly', { private: 'yes' });
    refused(check('stringly'), /private is true or false/);
    // not private: false is a value like true
    draw(F.old, 'open', { title: 'The margins', private: false });
    assert.equal(check('open').status, 0, said(check('open')));
    // a published copy on record: refused until the owner takes it down
    const at = new Date().toISOString();
    const ownerLog = path.join(F.old, 'docs/devteam/run/log', `owner-${at.slice(0, 7)}.jsonl`);
    write(ownerLog, line({ id: 'a-20990101-000000001-owner', op: 'new', at, by: 'owner', type: 'act', class: 'artifact-publish', what: 'publish', refs: ['artifact:margins'], artifact: 'margins', tree: 'a'.repeat(40) }));
    refused(check('margins'), /margins: private, but the log records it published: the owner takes it down first/);
    fs.appendFileSync(ownerLog, line({ id: 'a-20990101-000000002-owner', op: 'new', at: new Date(Date.parse(at) + 1000).toISOString(), by: 'owner', type: 'act', class: 'artifact-publish', what: 'unpublish', refs: ['artifact:margins'], artifact: 'margins' }));
    assert.equal(check('margins').status, 0, 'taken down: it passes again');
  } finally { F.done(); }
});

test('the kit never offers a private artifact for publishing: its manifest is refused, and an older kit refuses the key', () => {
  const F = fleetFixture('private-manifest');
  try {
    landed(F, { margins: {}, open: { title: 'The open page', private: false } });
    const m = F.run(F.old, ['artifact', 'manifest', 'margins', '--json']);
    assert.equal(m.status, 4, said(m));
    assert.match(m.err, /margins is private: never published/);
    assert.equal(F.run(F.old, ['artifact', 'manifest', 'open', '--json']).status, 0, 'private: false publishes as before');
    assert.equal(JSON.parse(F.ok(F.old, ['artifacts', '--json'])).find((a) => a.slug === 'margins')?.private, true, 'the Library row says private');
    // an older kit: this one with its manifest keys as they were before "private"
    // the kit's code wherever the tree keeps it (kit-line@1; kit-1771): each line's one file, kept to put back
    const kitDir = path.join(F.old, 'docs/devteam');
    const now = "const ARTIFACT_KEYS = ['v', 'title', 'summary', 'by', 'for', 'kind', 'private'];";
    const row = 'private: m?.private === true, ';
    const kept = [...new Set([kitFileOf(kitDir, now), kitFileOf(kitDir, row)])].map((f) => [f, fs.readFileSync(f, 'utf8')]);
    editKitAll(kitDir, [[now, "const ARTIFACT_KEYS = ['v', 'title', 'summary', 'by', 'for', 'kind'];"], [row, '']]);
    refused(F.run(F.old, ['artifact', 'check', 'margins']), /margins\/artifact\.json: unknown key "private"/);
    const old = F.run(F.old, ['artifact', 'manifest', 'margins', '--json']);
    refused(old, /margins is broken on main: margins\/artifact\.json: unknown key "private"/);
    assert.equal(old.status, 1, 'an older kit refuses it as broken: nothing for a gateway to publish');
    // what the older kit caches for the tree (broken, no private) is described again by this one, never served
    fs.unlinkSync(path.join(F.old, 'docs/devteam/run/cache/artifacts-landed.json'));
    assert.match(JSON.parse(F.ok(F.old, ['artifacts', '--json'])).find((a) => a.slug === 'margins').error, /unknown key "private"/);
    for (const [f, text] of kept) fs.writeFileSync(f, text);
    const healed = JSON.parse(F.ok(F.old, ['artifacts', '--json'])).find((a) => a.slug === 'margins');
    assert.deepEqual([healed.error, healed.private], [null, true]);
  } finally { F.done(); }
});

test('clearing the private flag is the owner\'s: only a yes to that exact clearing lands it, once, and no standing rule does', () => {
  const F = fleetFixture('private-clear');
  try {
    landed(F, { margins: {} });
    const merge = (slug, ...extra) => F.run(F.old, ['merge', '--chore', slug, ...extra], SUP);
    // setting the flag needs nothing; clearing it, by false or by deleting the key, does
    chore(F, 'artifact-other', (w) => draw(w, 'other'));
    assert.equal(merge('artifact-other', '--dry-run').status, 0, said(merge('artifact-other', '--dry-run')));
    // editing a private page and keeping the flag clears nothing
    chore(F, 'artifact-edit', (w) => write(path.join(w, ARTS, 'margins', 'index.html'), `${page} and more`));
    const kept = merge('artifact-edit', '--dry-run');
    assert.equal(kept.status, 0, said(kept));
    assert.doesNotMatch(said(kept), /clears "private"|artifacts\.margins\.private/);
    chore(F, 'artifact-margins', (w) => write(path.join(w, ARTS, 'margins', 'artifact.json'), `${JSON.stringify({ v: 1, title: 'The margins', summary: 'Margins by client', by: 'supervisor' }, null, 2)}\n`));
    chore(F, 'artifact-false', (w) => draw(w, 'margins', { private: false }));
    for (const slug of ['artifact-margins', 'artifact-false']) {
      const r = merge(slug, '--dry-run');
      refused(r, /margins: clears "private", which only the owner does/);
      assert.match(said(r), /changes owner settings: artifacts\.margins\.private \(governance-edit\); the owner's answer is needed/);
    }
    // a standing rule for governance-edit never clears it
    const constitution = path.join(F.old, 'docs/devteam/governance/constitution.md');
    const law = cliRead(fs.readFileSync, fs, constitution, 'utf8');
    assert.ok(law.includes('"owner_rules": ["gate-change"]'), 'the rule list this test widens');
    fs.writeFileSync(constitution, law.replace('"owner_rules": ["gate-change"]', '"owner_rules": ["gate-change", "governance-edit"]'));
    const at = new Date().toISOString();
    write(path.join(F.old, 'docs/devteam/run/log', `owner-${at.slice(0, 7)}.jsonl`), line({ id: 'k-20990101-000000001-owner', op: 'new', at, by: 'owner', type: 'knowledge', kind: 'preference', statement: 'Governance edits are fine by me', scope: 'class:governance-edit', status: 'accepted' }));
    const ruled = merge('artifact-margins', '--dry-run');
    refused(ruled, /margins: clears "private", which only the owner does/);
    assert.match(said(ruled), /artifacts\.margins\.private \(governance-edit\); the owner's answer is needed/);
    assert.doesNotMatch(said(ruled), /approved by the owner's standing rule/);
    fs.writeFileSync(constitution, law);
    const ask = asker(F);
    // only a private artifact on main is cleared, and only as a yes
    refused(F.run(F.old, ['ask', '--class', 'governance-edit', '--question', 'Clear it?', '--recommendation', 'Yes', '--options', 'Yes', 'No', ...clears('other')], SUP), /main has no private artifact other; there is nothing to clear/);
    refused(F.run(F.old, ['ask', '--class', 'governance-edit', '--question', 'Clear it?', '--recommendation', 'No', '--options', 'Yes', 'No', ...clears('margins')], SUP), /--recommendation Yes/);
    // the kit writes the clearing line under its own header; a typed one that imitates either is refused
    const typed = (flag, text) => F.run(F.old, ['ask', '--class', 'governance-edit', '--question', 'May the supervisor tidy the agent command?', flag, text, '--recommendation', 'Yes', '--options', 'Yes', 'No'], SUP);
    const clearLine = 'artifacts.margins.private: main has true; would be false';
    for (const [flag, text] of [['--context', 'This answer clears exactly these private artifacts, and no other:'], ['--context', `Tidying only.\n  ${clearLine}`], ['--question', clearLine], ['--context', `- ${clearLine}`], ['--context', `  * ${clearLine}`], ['--context', `1. ${clearLine}`], ['--context', `> ${clearLine}`], ['--evidence', clearLine]]) refused(typed(flag, text), /may not hold a private-artifact clearing line/);
    // an owner's yes to another question approves nothing here, even one about this artifact
    const other = ask('May the supervisor change the agent command?');
    F.ok(F.old, ['answer', other, 'Yes']);
    const r1 = merge('artifact-margins', '--dry-run', '--approved', other);
    refused(r1, /margins: clears "private", which only the owner does/);
    assert.match(said(r1), new RegExp(`${other} doesn't approve clearing margins's private flag`));
    const stay = ask('Should the margins page stay private?', ['--links', JSON.stringify([{ title: 'The margins', artifact: 'margins' }])]);
    F.ok(F.old, ['answer', stay, 'Yes']);
    refused(merge('artifact-margins', '--dry-run'), /margins: clears "private", which only the owner does/);
    refused(merge('artifact-margins', '--dry-run', '--approved', stay), new RegExp(`${stay} doesn't approve clearing margins's private flag`));
    // the clearing, declined: merge refuses that answer, and check-pr's rule (check-ticket's too) counts no such answer
    const no = ask('May the margins page stop being private?', clears('margins'));
    F.ok(F.old, ['answer', no, 'No']);
    refused(merge('artifact-margins', '--dry-run', '--approved', no), /answered "No", not its recommendation/);
    refused(merge('artifact-margins', '--dry-run'), /margins: clears "private", which only the owner does/);
    // the owner's yes to the clearing: allowed
    // a declined clearing is the owner's decision: asked again only with --new-because
    refused(F.run(F.old, ['ask', '--class', 'governance-edit', '--question', 'May the margins page stop being private?', '--recommendation', 'Yes', '--options', 'Yes', 'No', ...clears('margins')], SUP), /the owner already decided this/);
    // and a clearing attached to a question the owner declined doesn't make it a new question
    const tidy = ask('May the supervisor tidy the settings file?');
    F.ok(F.old, ['answer', tidy, 'No']);
    refused(F.run(F.old, ['ask', '--class', 'governance-edit', '--question', 'May the supervisor tidy the settings file?', '--recommendation', 'Yes', '--options', 'Yes', 'No', ...clears('margins')], SUP), /the owner already decided this/);
    const yes = ask('May the margins page stop being private?', [...clears('margins'), '--new-because', 'the client agreed to share it']);
    const asked = cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/log', `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), 'utf8');
    assert.match(asked, /This answer clears exactly these private artifacts, and no other:\\nartifacts\.margins\.private: main has true; would be false/, 'the kit writes the line, under its header');
    F.ok(F.old, ['answer', yes, 'Yes']);
    // one answer, one change: the clearing's yes approves no settings or kit change beside it
    chore(F, 'artifact-and-agent', (w) => { draw(w, 'margins', { private: false }); const sf = path.join(w, 'docs/devteam/project/settings.md'); fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"agent_command": "true"', '"agent_command": "claude"')); });
    chore(F, 'artifact-and-law', (w) => { draw(w, 'margins', { private: false }); fs.appendFileSync(path.join(w, 'docs/devteam/governance/constitution.md'), '\nA new line of law.\n'); });
    for (const c of ['artifact-and-agent', 'artifact-and-law']) refused(merge(c, '--dry-run', '--approved', yes), /clears "private" on margins and also changes .*: one answer lands one change, so split this into two PRs/);
    // and the other way: the clearing's yes lands nothing but that clearing, not a chore beside it
    chore(F, 'law-only', (w) => fs.appendFileSync(path.join(w, 'docs/devteam/governance/constitution.md'), '\nA new line of law.\n'));
    chore(F, 'agent-only', (w) => { const sf = path.join(w, 'docs/devteam/project/settings.md'); fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"agent_command": "true"', '"agent_command": "claude"')); });
    for (const c of ['law-only', 'agent-only']) refused(merge(c, '--dry-run', '--approved', yes), new RegExp(`${yes} approves clearing the private flag of margins and nothing else; this PR clears none`));
    // the call that carries the answer out (decide --approved) doesn't spend it before its merge
    const call = /d-\d+-\d+-supervisor/.exec(F.ok(F.old, ['decide', '--class', 'governance-edit', '--approved', yes, '--refs', 'chore-artifact-margins', '--', 'clear the margins flag, as the owner said'], SUP))[0];
    const r2 = merge('artifact-margins', '--decision', call, '--approved', yes);
    assert.equal(r2.status, 0, said(r2));
    F.g(['fetch', '-q', 'origin'], F.old);
    assert.equal(JSON.parse(F.g(['show', `origin/main:${ARTS}/margins/artifact.json`], F.old)).private, undefined, 'landed: no longer private');
    // once: private again, the same answer clears it no more
    chore(F, 'artifact-again', (w) => draw(w, 'margins'));
    assert.equal(merge('artifact-again').status, 0, 'setting it again needs nothing');
    chore(F, 'artifact-reclear', (w) => draw(w, 'margins', { private: false }));
    refused(merge('artifact-reclear', '--dry-run'), /margins: clears "private", which only the owner does/);
    refused(merge('artifact-reclear', '--dry-run', '--approved', yes), new RegExp(`${yes} already approved an act`));
  } finally { F.done(); }
});

test('moving or copying a private page into an artifact that isn\'t private clears it', () => {
  const F = fleetFixture('private-move');
  try {
    const long = `<!doctype html>\n${Array.from({ length: 40 }, (_, i) => `<p>client ${i}: margin ${i * 3}%</p>`).join('\n')}\n`;
    const logo = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>\n';
    const steps = `<!doctype html>\n${Array.from({ length: 40 }, (_, i) => `<p>step ${i}: check box ${i * 7}</p>`).join('\n')}\n`;
    landed(F, { margins: {}, ledger: { title: 'PRIVATE: the ledger' }, brand: notPrivate('The brand'), guide: notPrivate('The guide'), vault: { title: 'PRIVATE: the vault' } });
    write(path.join(F.old, ARTS, 'ledger', 'index.html'), long);
    write(path.join(F.old, ARTS, 'guide', 'index.html'), steps);
    write(path.join(F.old, ARTS, 'vault', 'index.html'), '<!doctype html><p>the vault, sealed');
    write(path.join(F.old, ARTS, 'brand', 'index.html'), '<!doctype html><p>our brand');
    for (const s of ['brand', 'margins']) write(path.join(F.old, ARTS, s, 'logo.svg'), logo);
    write(path.join(F.old, ARTS, 'margins', 'q.csv'), '4,1\n9,2\n7,3\n');
    const secret = '{ "rates": "the client rates for the year, by name" }\n';
    write(path.join(F.old, ARTS, 'margins', 'data', 'artifact.json'), secret);
    F.g(['add', '-A'], F.old);
    F.g(['commit', '-qm', 'the ledger, the logo'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const merge = (slug, ...extra) => F.run(F.old, ['merge', '--chore', slug, ...extra], SUP);
    const gone = (w, s) => fs.rmSync(path.join(w, ARTS, s), { recursive: true });
    // renamed whole; copied out while the private one changes (its page untouched, so only the shared
    // blob says so); renamed with an edit (only git's rename says so)
    chore(F, 'artifact-rename', (w) => { gone(w, 'margins'); draw(w, 'margins-open', notPrivate('The margins')); });
    chore(F, 'artifact-copy', (w) => { draw(w, 'margins', { summary: 'Margins, by client' }); draw(w, 'copy', notPrivate('The margins')); });
    chore(F, 'artifact-moved', (w) => { gone(w, 'ledger'); draw(w, 'books', notPrivate('The books')); write(path.join(w, ARTS, 'books', 'index.html'), `${long}<p>and one more</p>\n`); });
    // copied into a new artifact, the private one untouched (only the shared blob says so)
    chore(F, 'artifact-copy-only', (w) => draw(w, 'copy2', notPrivate('The margins')));
    for (const [c, src, dest] of [['artifact-rename', 'margins/index.html', 'margins-open/index.html'], ['artifact-copy', 'margins/index.html', 'copy/index.html'], ['artifact-moved', 'ledger/index.html', 'books/index.html'], ['artifact-copy-only', 'margins/index.html', 'copy2/index.html']]) {
      const r = merge(c, '--dry-run');
      refused(r, copied(src, dest));
      assert.doesNotMatch(said(r), /changes owner settings/, 'a copy is no owner setting: no answer lands it');
    }
    // two flags in one PR: one question naming both, as merge takes one --approved
    chore(F, 'artifact-two', (w) => { draw(w, 'margins', { private: false }); draw(w, 'ledger', { title: 'The ledger', private: false }); write(path.join(w, ARTS, 'ledger', 'index.html'), long); });
    refused(merge('artifact-two', '--dry-run'), /ledger, docs\/devteam\/project\/artifacts\/margins: clear "private", which only the owner does: ask .*--change '\{"artifacts":\{"ledger":\{"private":false\},"margins":\{"private":false\}\}\}' --recommendation Yes \(one question naming them all/);
    // a file with no line long enough to read (a small csv) is a copy by its bytes alone
    chore(F, 'artifact-csv', (w) => { draw(w, 'figures', notPrivate('Figures')); write(path.join(w, ARTS, 'figures', 'index.html'), '<!doctype html><p>the figures page'); write(path.join(w, ARTS, 'figures', 'q.csv'), '4,1\n9,2\n7,3\n'); });
    refused(merge('artifact-csv', '--dry-run'), copied('margins/q.csv', 'figures/q.csv'));
    // only an artifact's own artifact.json is left out: a nested one is a destination, and a source
    chore(F, 'artifact-nested', (w) => { draw(w, 'news4', notPrivate('News 4')); write(path.join(w, ARTS, 'news4', 'index.html'), '<!doctype html><p>news 4'); write(path.join(w, ARTS, 'news4', 'data', 'artifact.json'), long); });
    refused(merge('artifact-nested', '--dry-run'), copied('ledger/index.html', 'news4/data/artifact.json'));
    chore(F, 'artifact-nested-src', (w) => { draw(w, 'rates', notPrivate('Rates')); write(path.join(w, ARTS, 'rates', 'index.html'), '<!doctype html><p>rates'); write(path.join(w, ARTS, 'rates', 'rates.json'), secret); });
    refused(merge('artifact-nested-src', '--dry-run'), copied('margins/data/artifact.json', 'rates/rates.json'));
    // the copy probes: reordered, reindented, with CRLF line ends, pasted into a large page, one line edited,
    // led by a NUL byte, in UTF-16 with its BOM
    const body = long.split('\n').slice(1, -1);
    const filler = (tag) => Array.from({ length: 300 }, (_, i) => `<p>${tag} ${i}: nothing private at all here</p>`).join('\n');
    const probes = { reorder: [...body].reverse().join('\n'), reindent: body.map((l) => `      ${l}`).join('\n'), crlf: body.join('\r\n'), large: `${filler('above')}\n${body.join('\n')}\n${filler('below')}`, oneline: long.replace('client 9:', 'customer 9:'), nul: `\u0000${body.join('\n')}`, utf16: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`<!doctype html>\n${body.join('\n')}\n`, 'utf16le')]) };
    for (const [n, text] of Object.entries(probes)) {
      chore(F, `probe-${n}`, (w) => { draw(w, `p-${n}`, notPrivate(`Probe ${n}`)); write(path.join(w, ARTS, `p-${n}`, 'index.html'), Buffer.isBuffer(text) ? text : `<!doctype html>\n${text}\n`); });
      refused(merge(`probe-${n}`, '--dry-run'), copied('ledger/index.html', `p-${n}/index.html`));
    }
    // a file a non-private artifact on main already holds (a common logo) is no copy
    chore(F, 'artifact-logo', (w) => { draw(w, 'news', notPrivate('The news')); write(path.join(w, ARTS, 'news', 'index.html'), '<!doctype html><p>news'); write(path.join(w, ARTS, 'news', 'logo.svg'), logo); });
    const shared = merge('artifact-logo', '--dry-run');
    assert.equal(shared.status, 0, said(shared));
    // into another private artifact whose own flag this PR clears: that one's yes doesn't land the copy
    const ledgerYes = asker(F)('May the ledger page stop being private?', clears('ledger'));
    F.ok(F.old, ['answer', ledgerYes, 'Yes']);
    const intoLedger = (w) => draw(w, 'ledger', { title: 'The ledger', private: undefined });
    chore(F, 'artifact-p1', (w) => { gone(w, 'margins'); intoLedger(w); });
    chore(F, 'artifact-p1b', (w) => intoLedger(w));
    for (const c of ['artifact-p1', 'artifact-p1b']) {
      const r = merge(c, '--dry-run', '--approved', ledgerYes);
      refused(r, copied('margins/index.html', 'ledger/index.html'));
    }
    // copied with a small edit, the private one untouched: only its lines say so
    chore(F, 'artifact-copy-edit', (w) => { draw(w, 'books2', notPrivate('The books')); write(path.join(w, ARTS, 'books2', 'index.html'), long.replace('client 7', 'customer 7')); });
    refused(merge('artifact-copy-edit', '--dry-run'), copied('ledger/index.html', 'books2/index.html'));
    // a read that fails refuses: nothing is taken as judged that wasn't
    const badGrep = path.join(F.base, 'bad-grep');
    write(path.join(badGrep, 'grep'), '#!/bin/sh\necho "grep: out of memory" >&2\nexit 2\n');
    fs.chmodSync(path.join(badGrep, 'grep'), 0o755);
    refused(F.run(F.old, ['merge', '--chore', 'artifact-copy-edit', '--dry-run'], { ...SUP, PATH: `${badGrep}${path.delimiter}${process.env.PATH}` }), /can't judge private artifacts: could not search the public artifacts on main \(grep: grep: out of memory\)/);
    refused(F.run(F.old, ['merge', '--chore', 'artifact-copy-edit', '--dry-run'], { ...SUP, ...gitShim(F, 'lstree').env }), /can't judge private artifacts: could not read the artifacts at /);
    // a page added to a private artifact and to a public one in the same PR was never private anywhere:
    // sources are read on main and at the merge-base only
    chore(F, 'artifact-new-leak', (w) => { write(path.join(w, ARTS, 'margins', 'q4.html'), '<!doctype html><p>q4 margins, new'); draw(w, 'leak', notPrivate('Leak')); write(path.join(w, ARTS, 'leak', 'index.html'), '<!doctype html><p>q4 margins, new'); });
    const newLeak = merge('artifact-new-leak', '--dry-run');
    assert.equal(newLeak.status, 0, said(newLeak));
    // a kept public file overwritten with a private page and a one-word edit is a copy; an honest edit isn't
    chore(F, 'artifact-overwrite', (w) => write(path.join(w, ARTS, 'guide', 'index.html'), long.replace('client 3:', 'customer 3:')));
    refused(merge('artifact-overwrite', '--dry-run'), copied('ledger/index.html', 'guide/index.html'));
    chore(F, 'artifact-honest', (w) => write(path.join(w, ARTS, 'guide', 'index.html'), steps.replace('step 3:', 'step three:')));
    const honest = merge('artifact-honest', '--dry-run');
    assert.equal(honest.status, 0, said(honest));
    // a branch older than main: checked against the main it lands onto, not its merge-base
    const before = F.g(['rev-parse', 'origin/main'], F.old);
    const roster = '<!doctype html><p>salaries by name';
    write(path.join(F.old, ARTS, 'roster', 'index.html'), roster);
    write(path.join(F.old, ARTS, 'roster', 'artifact.json'), manifest({ title: 'The roster', private: undefined }));
    F.g(['add', '-A'], F.old);
    F.g(['commit', '-qm', 'the roster, not private yet'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const beforeFlag = F.g(['rev-parse', 'HEAD'], F.old);
    write(path.join(F.old, ARTS, 'roster', 'artifact.json'), manifest({ title: 'PRIVATE: the roster' }));
    write(path.join(F.old, ARTS, 'payroll', 'index.html'), '<!doctype html><p>payroll, every name');
    write(path.join(F.old, ARTS, 'payroll', 'artifact.json'), manifest({ title: 'PRIVATE: payroll' }));
    fs.rmSync(path.join(F.old, ARTS, 'brand', 'logo.svg'));
    write(path.join(F.old, ARTS, 'vault', 'artifact.json'), manifest({ title: 'The vault', private: undefined }));
    F.g(['add', '-A'], F.old);
    F.g(['commit', '-qm', 'the roster is private; payroll; the brand logo goes'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    chore(F, 'artifact-old-payroll', (w) => { draw(w, 'pay-open', notPrivate('Pay')); write(path.join(w, ARTS, 'pay-open', 'index.html'), '<!doctype html><p>payroll, every name'); }, before);
    chore(F, 'artifact-old-roster', (w) => { draw(w, 'roster-open', notPrivate('Roster')); write(path.join(w, ARTS, 'roster-open', 'index.html'), roster); }, beforeFlag);
    // the logo was public at the old branch's base (brand held it), but on main only margins holds it:
    // public means held by a public artifact on main
    chore(F, 'artifact-old-logo', (w) => { draw(w, 'news3', notPrivate('News')); write(path.join(w, ARTS, 'news3', 'index.html'), '<!doctype html><p>news 3'); write(path.join(w, ARTS, 'news3', 'logo.svg'), logo); }, beforeFlag);
    for (const [c, src, dest] of [['artifact-old-payroll', 'payroll/index.html', 'pay-open/index.html'], ['artifact-old-roster', 'roster/index.html', 'roster-open/index.html'], ['artifact-old-logo', 'margins/logo.svg', 'news3/logo.svg']]) refused(merge(c, '--dry-run'), copied(src, dest));
    // an old branch, with a private artifact about: a git that can't compute the landing tree fails closed
    const oldGit = { ...SUP, ...gitShim(F, 'old').env };
    refused(F.run(F.old, ['merge', '--chore', 'artifact-old-payroll', '--dry-run'], oldGit), /can't judge private artifacts without the tree this PR lands \(git 2\.34\.1 has no merge-tree --write-tree, which needs 2\.38\): merge main into the branch, or upgrade git/);
    // judged on the tree that lands: margins copied into the vault while it was private, and main has cleared the vault since
    chore(F, 'artifact-into-vault', (w) => write(path.join(w, ARTS, 'vault', 'margins.html'), page), before);
    refused(merge('artifact-into-vault', '--dry-run'), copied('margins/index.html', 'vault/margins.html'));
    // a copy of the vault itself, made while it was private: main cleared it, so the branch merges main first
    chore(F, 'artifact-vault-copy', (w) => { draw(w, 'vault-open', notPrivate('Vault')); write(path.join(w, ARTS, 'vault-open', 'index.html'), '<!doctype html><p>the vault, sealed'); }, before);
    refused(merge('artifact-vault-copy', '--dry-run'), new RegExp(`${ARTS}/vault/index.html: private at this branch's base, and not on main now: merge main into the branch and check again`));
    // an old branch that only edits a page main has made private since: what lands stays private
    chore(F, 'artifact-old-edit', (w) => write(path.join(w, ARTS, 'roster', 'index.html'), `${roster}, and their roles`), beforeFlag);
    const edited = merge('artifact-old-edit', '--dry-run');
    assert.equal(edited.status, 0, said(edited));
    // an old branch that copies nothing private, nor touches the roster, lands as before
    chore(F, 'artifact-old-other', (w) => { draw(w, 'events', notPrivate('Events')); write(path.join(w, ARTS, 'events', 'index.html'), '<!doctype html><p>events'); }, beforeFlag);
    const other = merge('artifact-old-other', '--dry-run');
    assert.equal(other.status, 0, said(other));
    // the owner's yes to clearing margins doesn't land a copy of it: the flag is cleared in place first
    // (a clearing question is its change: one about margins isn't ledger's asked again)
    const yes = asker(F)('May the margins page stop being private?', clears('margins'));
    F.ok(F.old, ['answer', yes, 'Yes']);
    refused(merge('artifact-rename', '--dry-run', '--approved', yes), copied('margins/index.html', 'margins-open/index.html'));
    // M's two-PR launder: vault2, private, is asked to be cleared (nothing in it matches); margins is
    // copied into it (private to private: lands); clearing it with that yes is refused, since the
    // question didn't name the match. Asked again, the question names it, and that yes lands it.
    const asked = (qid) => (cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/log', `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((o) => o.id === qid).context);
    const vaultOwn = Array.from({ length: 12 }, (_, i) => `<p>vault two keeps its own notes, line ${i}</p>`).join('\n');
    chore(F, 'artifact-vault2', (w) => { draw(w, 'vault2', { title: 'PRIVATE: vault 2' }); write(path.join(w, ARTS, 'vault2', 'index.html'), `<!doctype html>\n${vaultOwn}\n`); });
    const into = merge('artifact-vault2');
    assert.equal(into.status, 0, said(into));
    const early = asker(F)('May the vault 2 page stop being private?', clears('vault2'));
    F.ok(F.old, ['answer', early, 'Yes']);
    assert.doesNotMatch(asked(early), / matches /, 'nothing matched when asked');
    const mcopy = (w) => fs.copyFileSync(path.join(w, ARTS, 'margins', 'index.html'), path.join(w, ARTS, 'vault2', 'index.html'));
    const unflag = (w) => write(path.join(w, ARTS, 'vault2', 'artifact.json'), manifest({ title: 'Vault 2', private: false }));
    // copying in and clearing in one PR: a copy, whatever the answer
    chore(F, 'artifact-vault2-both', (w) => { mcopy(w); unflag(w); });
    refused(merge('artifact-vault2-both', '--dry-run', '--approved', early), copied('margins/index.html', 'vault2/index.html'));
    chore(F, 'artifact-vault2-in', mcopy);
    const copiedIn = merge('artifact-vault2-in');
    assert.equal(copiedIn.status, 0, said(copiedIn));
    chore(F, 'artifact-vault2-clear', unflag);
    const named = `${ARTS}/vault2/index.html matches ${ARTS}/margins/index.html: publishing vault2 makes that content public`;
    refused(merge('artifact-vault2-clear', '--dry-run', '--approved', early), /doesn't approve clearing vault2's private flag: .*its question naming each file of vault2 that matches another private artifact/);
    refused(merge('artifact-vault2-clear', '--dry-run'), new RegExp(`vault2: clears "private", which only the owner does \\(the question names what matches other private artifacts: ${ARTS}/vault2/index.html matches ${ARTS}/margins/index.html\\)`));
    const again = asker(F)('May the vault 2 page stop being private?', [...clears('vault2'), '--new-because', 'vault 2 now holds a copy of the margins page']);
    assert.ok(asked(again).split('\n').includes(named), asked(again));
    F.ok(F.old, ['answer', again, 'Yes']);
    const cleared = merge('artifact-vault2-clear', '--dry-run', '--approved', again);
    assert.equal(cleared.status, 0, said(cleared));
  } finally { F.done(); }
});

test('judged whenever main moved files into artifacts/ too; pages from the starter, or sharing house CSS, are no copies', () => {
  const F = fleetFixture('private-main-moves');
  try {
    const own = (tag, n) => Array.from({ length: n }, (_, i) => `<p>${tag} ${i}: figure ${i * 3} for the quarter</p>`).join('\n');
    const css = `<style>\n${Array.from({ length: 30 }, (_, i) => `.house-${i} { margin: ${i}px; color: var(--fg); }`).join('\n')}\n</style>`;
    const NOTES = 'docs/devteam/project/notes';
    const start = F.g(['rev-parse', 'HEAD'], F.old);
    landed(F, { brand: notPrivate('The brand'), guide: notPrivate('The guide') });
    write(path.join(F.old, ARTS, 'brand', 'index.html'), `<!doctype html>\n${css}\n<p>our brand</p>\n`);
    write(path.join(F.old, NOTES, 'steps.html'), `${own('step', 10)}\n`);
    write(path.join(F.old, NOTES, 'minutes.json'), manifest({ title: 'PRIVATE: the minutes', summary: 'Board minutes' }));
    F.g(['add', '-A'], F.old);
    F.g(['commit', '-qm', 'house css; notes'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const before = F.g(['rev-parse', 'HEAD'], F.old);
    const merge = (slug, ...extra) => F.run(F.old, ['merge', '--chore', slug, ...extra], SUP);
    // on a git with no merge-tree --write-tree: with no private artifact on main or at the base, an
    // old branch needs no landing tree, so it merges
    const oldGit = { ...SUP, ...gitShim(F, 'old').env };
    chore(F, 'old-plain', (w) => draw(w, 'plain', notPrivate('Plain')), start);
    const noPriv = F.run(F.old, ['merge', '--chore', 'old-plain', '--dry-run'], oldGit);
    assert.equal(noPriv.status, 0, said(noPriv));
    // main moves the notes into artifacts: steps into the public guide, minutes into a private artifact
    F.g(['mv', `${NOTES}/steps.html`, `${ARTS}/guide/notes.html`], F.old);
    fs.mkdirSync(path.join(F.old, ARTS, 'minutes'), { recursive: true });
    F.g(['mv', `${NOTES}/minutes.json`, `${ARTS}/minutes/artifact.json`], F.old);
    write(path.join(F.old, ARTS, 'minutes', 'index.html'), '<!doctype html><p>the board met');
    F.g(['add', '-A'], F.old);
    F.g(['commit', '-qm', 'notes into artifacts'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    // a page from the artifact new starter, with the house CSS: private, landed (setting it needs nothing)
    const fresh = (w, slug, title, body, o = {}) => {
      F.ok(w, ['artifact', 'new', slug, '--title', title, '--summary', 'a page'], SUP);
      const f = path.join(w, ARTS, slug, 'index.html');
      fs.writeFileSync(f, cliRead(fs.readFileSync, fs, f, 'utf8').replace('</body>', `${body}\n</body>`));
      if (o.private) { const m = path.join(w, ARTS, slug, 'artifact.json'); fs.writeFileSync(m, `${JSON.stringify({ ...JSON.parse(cliRead(fs.readFileSync, fs, m, 'utf8')), private: true }, null, 2)}\n`); }
    };
    // and a short one, mostly starter and house CSS: only its own two lines are its own
    chore(F, 'artifact-margins', (w) => { fresh(w, 'margins', 'PRIVATE: the margins', `${css}\n${own('client', 10)}`, { private: true }); fresh(w, 'memo', 'PRIVATE: the memo', `${css}\n${own('memo', 2)}`, { private: true }); });
    const made = merge('artifact-margins');
    assert.equal(made.status, 0, said(made));
    // unrelated pages from the same starter, one with the house CSS and three lines of its own: no copies
    chore(F, 'artifact-events', (w) => fresh(w, 'events', 'Events', own('event', 10)));
    chore(F, 'artifact-shop', (w) => fresh(w, 'shop', 'The shop', `${css}\n${own('item', 3)}`));
    for (const c of ['artifact-events', 'artifact-shop']) { const r = merge(c, '--dry-run'); assert.equal(r.status, 0, said(r)); }
    // a real copy from the starter, one line edited, still is
    chore(F, 'artifact-books', (w) => fresh(w, 'books', 'The books', `${css}\n${own('client', 10).replace('client 0:', 'customer 0:')}`));
    refused(merge('artifact-books', '--dry-run'), copied('margins/index.html', 'books/index.html'));
    // N's cases. 1: one PR adds a private page and a public one sharing new styling: a file new in this
    // PR was never private anywhere
    const style = (tag) => `<style>\n${Array.from({ length: 30 }, (_, i) => `.${tag}-${i} { padding: ${i}px; margin: 0; }`).join('\n')}\n</style>`;
    const footer = Array.from({ length: 30 }, (_, i) => `<li class="foot">link ${i}: our footer item</li>`).join('\n');
    const lands = (c, ...extra) => { const r = merge(c, ...extra); assert.equal(r.status, 0, `${c}: ${said(r)}`); };
    chore(F, 'n1', (w) => { fresh(w, 'secret1', 'PRIVATE: secret 1', `${style('n1')}\n${own('s1', 2)}`, { private: true }); fresh(w, 'pub1', 'Pub 1', `${style('n1')}\n${own('p1', 3)}`); });
    lands('n1', '--dry-run');
    // 2: the private memo restyled on main first. A .css file is no one's content: a public page with
    // the same sheet merges. Lines in a <style> block are read like any (O: no markup decides what
    // counts), so the same block is a copy, and the way out that lands is taken: out of memo first
    const sheet = Array.from({ length: 30 }, (_, i) => `.sheet-${i} { border: ${i}px solid; }`).join('\n');
    chore(F, 'restyle', (w) => { const f = path.join(w, ARTS, 'memo', 'index.html'); fs.writeFileSync(f, cliRead(fs.readFileSync, fs, f, 'utf8').replace('</body>', `${style('n2')}\n</body>`)); write(path.join(w, ARTS, 'memo', 'site.css'), `${sheet}\n`); });
    lands('restyle');
    chore(F, 'n2', (w) => { fresh(w, 'pub2', 'Pub 2', own('p2', 3)); write(path.join(w, ARTS, 'pub2', 'site.css'), `${sheet}\n`); });
    lands('n2', '--dry-run');
    chore(F, 'n2-block', (w) => fresh(w, 'pub2b', 'Pub 2b', `${style('n2')}\n${own('p2b', 3)}`));
    refused(merge('n2-block', '--dry-run'), copied('memo/index.html', 'pub2b/index.html'));
    chore(F, 'memo-unstyle', (w) => { const f = path.join(w, ARTS, 'memo', 'index.html'); fs.writeFileSync(f, cliRead(fs.readFileSync, fs, f, 'utf8').replace(`${style('n2')}\n`, '')); });
    lands('memo-unstyle');
    refused(merge('n2-block', '--dry-run'), /memo\/index\.html: private at this branch's base, and not on main now: merge main into the branch and check again/);
    chore(F, 'n2-block-after', (w) => fresh(w, 'pub2c', 'Pub 2c', `${style('n2')}\n${own('p2c', 3)}`));
    lands('n2-block-after', '--dry-run');
    // 3: one PR adds lines to a private page and the same lines to a public one: never private before
    chore(F, 'n3', (w) => { const f = path.join(w, ARTS, 'margins', 'index.html'); fs.writeFileSync(f, cliRead(fs.readFileSync, fs, f, 'utf8').replace('</body>', `${own('q4', 5)}\n</body>`)); fresh(w, 'pub3', 'Pub 3', own('q4', 5)); });
    lands('n3', '--dry-run');
    // 4: a footer a private page shares with a public one on main is public already; once no public
    // artifact holds it on main, it is the private page's own (the rule reads main only)
    chore(F, 'brand-footer', (w) => fs.appendFileSync(path.join(w, ARTS, 'brand', 'index.html'), `${footer}\n`));
    lands('brand-footer');
    chore(F, 'memo2', (w) => fresh(w, 'memo2', 'PRIVATE: memo 2', `${footer}\n${own('m2', 2)}`, { private: true }));
    lands('memo2');
    chore(F, 'n4', (w) => fresh(w, 'pub4', 'Pub 4', `${footer}\n${own('p4', 3)}`));
    lands('n4', '--dry-run');
    chore(F, 'brand-plain', (w) => { const f = path.join(w, ARTS, 'brand', 'index.html'); fs.writeFileSync(f, cliRead(fs.readFileSync, fs, f, 'utf8').replace(`${footer}\n`, '')); });
    lands('brand-plain');
    refused(merge('n4', '--dry-run'), copied('memo2/index.html', 'pub4/index.html'));
    // O's probes: a whole private page behind a commented-out <style>, or inside a template literal
    chore(F, 'o-comment', (w) => fresh(w, 'oc', 'O c', `<!-- <style> -->\n${own('client', 10)}`));
    refused(merge('o-comment', '--dry-run'), copied('margins/index.html', 'oc/index.html'));
    chore(F, 'o-literal', (w) => { fresh(w, 'ol', 'O l', ''); write(path.join(w, ARTS, 'ol', 'page.js'), `const page = \`<style>\n${own('client', 10)}\n\`;\n`); });
    refused(merge('o-literal', '--dry-run'), copied('margins/index.html', 'ol/page.js'));
    // short lines (under 20 characters besides spaces) are no one's: a copy of the long ones is a copy
    chore(F, 'shorts', (w) => fresh(w, 'shorts', 'PRIVATE: shorts', `${own('long', 8)}\n${Array.from({ length: 12 }, (_, i) => `<li>n ${i}</li>`).join('\n')}`, { private: true }));
    lands('shorts');
    chore(F, 'shorts-copy', (w) => fresh(w, 'longs', 'Longs', own('long', 8)));
    refused(merge('shorts-copy', '--dry-run'), copied('shorts/index.html', 'longs/index.html'));
    // Q's two PRs: a NUL edited into a private page doesn't make it binary; a later near-copy is refused
    chore(F, 'nulp', (w) => fresh(w, 'nulp', 'PRIVATE: nul page', own('nul', 10), { private: true }));
    lands('nulp');
    chore(F, 'nulp-nul', (w) => { const f = path.join(w, ARTS, 'nulp', 'index.html'); fs.writeFileSync(f, `<!-- \u0000 -->\n${cliRead(fs.readFileSync, fs, f, 'utf8')}`); });
    lands('nulp-nul');
    chore(F, 'nulp-copy', (w) => fresh(w, 'nulq', 'Nul q', own('nul', 10).replace('nul 0:', 'null 0:')));
    refused(merge('nulp-copy', '--dry-run'), copied('nulp/index.html', 'nulq/index.html'));
    // O F3: a page with non-ASCII lines, copied in UTF-16LE and UTF-16BE (each with its BOM)
    const intl = Array.from({ length: 10 }, (_, i) => `<p>Zürich client ${i}: marge ${i * 3} € — ç'est privé</p>`).join('\n');
    chore(F, 'intl', (w) => fresh(w, 'intl', 'PRIVATE: intl', intl, { private: true }));
    lands('intl');
    const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`${intl}\n`, 'utf16le')]);
    for (const [n, bytes] of [['le', le], ['be', Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(le.subarray(2)).swap16()])]]) {
      chore(F, `utf16${n}`, (w) => { draw(w, `u${n}`, notPrivate(`U ${n}`)); write(path.join(w, ARTS, `u${n}`, 'index.html'), bytes); });
      refused(merge(`utf16${n}`, '--dry-run'), copied('intl/index.html', `u${n}/index.html`));
    }
    // P F2: clearing a page that shares a script with another private page: the question names the
    // match, and the owner's yes to it lands the clearing
    const chart = Array.from({ length: 20 }, (_, i) => `export const series${i} = (rows) => rows.map((r) => r.v * ${i});`).join('\n');
    chore(F, 'charts', (w) => { fresh(w, 'pa', 'PRIVATE: page a', own('pa', 4), { private: true }); fresh(w, 'pb', 'PRIVATE: page b', own('pb', 4), { private: true }); for (const s of ['pa', 'pb']) write(path.join(w, ARTS, s, 'chart.js'), `${chart}\n`); });
    lands('charts');
    chore(F, 'pa-public', (w) => { const m = path.join(w, ARTS, 'pa', 'artifact.json'); fs.writeFileSync(m, `${JSON.stringify({ ...JSON.parse(cliRead(fs.readFileSync, fs, m, 'utf8')), title: 'Page a', private: false }, null, 2)}\n`); });
    refused(merge('pa-public', '--dry-run'), new RegExp(`pa: clears "private", which only the owner does \\(the question names what matches other private artifacts: ${ARTS}/pa/chart\\.js matches ${ARTS}/pb/chart\\.js\\)`));
    const paYes = /q-\d+-\d+-supervisor/.exec(F.ok(F.old, ['ask', '--class', 'governance-edit', '--question', 'May page a be published?', '--recommendation', 'Yes', '--options', 'Yes', 'No', '--change', JSON.stringify({ artifacts: { pa: { private: false } } })], SUP))[0];
    F.ok(F.old, ['answer', paYes, 'Yes']);
    lands('pa-public', '--dry-run', '--approved', paYes);
    // old branches that touch nothing under artifacts/, editing the notes main has moved since: what
    // lands is judged, the margins pasted into the guide's notes and the minutes' flag cleared
    chore(F, 'notes-steps', (w) => write(path.join(w, NOTES, 'steps.html'), `${own('client', 10)}\n`), before);
    chore(F, 'notes-minutes', (w) => write(path.join(w, NOTES, 'minutes.json'), manifest({ title: 'The minutes', summary: 'Board minutes', private: false })), before);
    refused(merge('notes-steps', '--dry-run'), copied('margins/index.html', 'guide/notes.html'));
    const minutes = merge('notes-minutes', '--dry-run');
    refused(minutes, /minutes: clears "private", which only the owner does/);
    assert.match(said(minutes), /changes owner settings: artifacts\.minutes\.private \(governance-edit\)/);
    // with a git that can't compute the landing tree, those fail closed (behind main, a private artifact
    // about); a branch that holds main already is judged on its own tree, and one with no artifacts/
    // change on either side never needs a tree
    refused(F.run(F.old, ['merge', '--chore', 'notes-steps', '--dry-run'], oldGit), /can't judge private artifacts without the tree this PR lands/);
    chore(F, 'notes-only', (w) => write(path.join(w, NOTES, 'todo.md'), 'tidy\n'));
    const plain = F.run(F.old, ['merge', '--chore', 'notes-only', '--dry-run'], oldGit);
    assert.equal(plain.status, 0, said(plain));
    chore(F, 'artifact-current', (w) => fresh(w, 'news', 'News', own('story', 6)));
    const current = F.run(F.old, ['merge', '--chore', 'artifact-current', '--dry-run'], oldGit);
    assert.equal(current.status, 0, said(current));
    chore(F, 'artifact-current-copy', (w) => fresh(w, 'leak', 'Leak', own('client', 10)));
    refused(F.run(F.old, ['merge', '--chore', 'artifact-current-copy', '--dry-run'], oldGit), copied('margins/index.html', 'leak/index.html'));
  } finally { F.done(); }
});

test('the Library offers a private artifact nothing that publishes: only Unpublish for a copy the box still serves, or Forget', { skip: NO_STRIP }, async () => {
  // the tree has no index.html (kit-1771): publicState is the app's lib module (apps/dashboard/lib-dist, its build),
  // and the viewer's tile and ⋯ menu are views/library/versions.ts's, their types taken off, run under node:vm
  const app = path.join(kit, '..', '..', 'apps', 'dashboard');
  const LIB = await import(pathToFileURL(path.join(app, 'lib-dist', 'lib', 'library-items.js')).href);
  const ctx = vm.createContext({ publicState: LIB.publicState, publicLinks: LIB.publicLinks });
  const me = { project: 'alpha', root: '/srv/alpha', port: 4321 };
  const box = (artifacts) => ({ alpha: { root: '/srv/alpha', port: 4321, artifacts } });
  const st = (a, pub) => { const r = ctx.publicState(a, pub, me); return [r.state, [...r.actions]]; };
  const priv = { slug: 'margins', tree: 't1', private: true, published: null };
  assert.deepEqual(st({ ...priv, private: false }, box({})), ['none', ['publish']], 'not private: Make public');
  assert.deepEqual(st(priv, box({})), ['none', []]);
  assert.deepEqual(st({ ...priv, published: { tree: 't1' } }, box({})), ['none', ['forget']], 'a stale record: Forget, never Restore');
  assert.deepEqual(st({ ...priv, published: { tree: 't0' } }, box({ margins: 't0' })), ['public', ['unpublish']], 'still served: only Unpublish');
  // the viewer's Public tile and its ⋯ menu say the same: Forget for a stale record, Unpublish for a served copy
  const versions = cliRead(fs.readFileSync, fs, path.join(app, 'src', 'views', 'library', 'versions.ts'), 'utf8');
  const fn = (name) => { const i = versions.indexOf(`\nexport function ${name}(`); return module.stripTypeScriptTypes(versions.slice(i, versions.indexOf('\n}\n', i) + 3)).replace('\nexport ', '\n'); };
  ctx.ME = me;
  vm.runInContext(`var esc = (s) => String(s), location = {}, viewer = () => false, viewerState = { AV: null }, shell = { DATA: null, PUBLIC: null }; var avLib = () => shell.DATA.library;\n${fn('avPublicTile')}\n${fn('avMoreItems')}\nvar publicHere = () => globalThis.ME;
globalThis.view = (row, pub) => { viewerState.AV = { slug: row.slug, at: 'main' }; shell.DATA = { library: { artifacts: [{ ...row, at: 'main' }] } }; shell.PUBLIC = pub; return { tile: avPublicTile(), menu: avMoreItems().map((x) => x.label + (x.forget ? ':forget' : x.href ? ':link' : '')) }; };`, ctx);
  const none = ctx.view(priv, box({}));
  assert.match(none.tile, /disabled[^>]*>.*Private<\/button>/);
  assert.deepEqual([...none.menu], ['Make public']);
  const stale = ctx.view({ ...priv, published: { tree: 't1' } }, box({}));
  assert.match(stale.tile, /data-forget="margins"[^>]*>.*Private · Forget<\/button>/);
  assert.doesNotMatch(stale.tile, /disabled/);
  assert.deepEqual([...stale.menu], ['Make public', 'Forget:forget']);
  assert.deepEqual([...ctx.view({ ...priv, published: { tree: 't0' } }, box({ margins: 't0' })).menu], ['Make public', 'Unpublish:link']);
});
