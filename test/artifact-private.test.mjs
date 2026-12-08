// Private artifacts (supervisor.md, Artifacts: Private): "private": true in artifact.json is a page
// that is never published. artifact check holds its title to PRIVATE and refuses one the log records
// as published; the kit's manifest refuses it (so the gateway never gets one); clearing the flag is
// the owner's, as an owner setting is: check-pr and merge refuse it without the owner's yes to a
// governance-edit question that links the artifact. An older kit refuses the key outright.
// The gateway's side is test/artifact-private.gateway.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fleetFixture, kit, write, line } from './lib/kit.mjs';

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
function chore(F, slug, fn) {
  const w = path.join(F.old, '.worktrees', `chore-${slug}`);
  F.g(['fetch', '-q', 'origin'], F.old);
  F.g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, 'origin/main'], F.old);
  fn(w);
  F.g(['add', '-A'], w);
  F.g(['commit', '-qm', slug], w);
  F.g(['push', '-q', 'origin', `chore-${slug}`], w);
  F.g(['worktree', 'remove', '--force', w], F.old);
  write(path.join(F.old, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: x\n\n## One-way doors\n\nNone.\n`);
}

test('artifact check: a private artifact\'s title contains PRIVATE, private is a boolean, and none is published', () => {
  const F = fleetFixture('private-check');
  try {
    const check = (slug) => F.run(F.old, ['artifact', 'check', slug]);
    draw(F.old, 'margins');
    assert.equal(check('margins').status, 0, said(check('margins')));
    draw(F.old, 'untitled', { title: 'The margins' });
    refused(check('untitled'), /untitled\/artifact\.json: a private artifact's title contains PRIVATE/);
    draw(F.old, 'lowercase', { title: 'private: the margins' });
    refused(check('lowercase'), /a private artifact's title contains PRIVATE/);
    draw(F.old, 'stringly', { private: 'yes' });
    refused(check('stringly'), /private is true or false/);
    // not private: no PRIVATE needed, and false is a value like true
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
    const kitFile = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
    const now = "const ARTIFACT_KEYS = ['v', 'title', 'summary', 'by', 'for', 'kind', 'private'];";
    const src = fs.readFileSync(kitFile, 'utf8');
    const row = 'private: m?.private === true, ';
    assert.ok(src.includes(now) && src.includes(row), 'the key list and the Library row this test reverts');
    fs.writeFileSync(kitFile, src.replace(now, "const ARTIFACT_KEYS = ['v', 'title', 'summary', 'by', 'for', 'kind'];").replace(row, ''));
    refused(F.run(F.old, ['artifact', 'check', 'margins']), /margins\/artifact\.json: unknown key "private"/);
    const old = F.run(F.old, ['artifact', 'manifest', 'margins', '--json']);
    refused(old, /margins is broken on main: margins\/artifact\.json: unknown key "private"/);
    assert.equal(old.status, 1, 'an older kit refuses it as broken: nothing for a gateway to publish');
    // what the older kit caches for the tree (broken, no private) is described again by this one, never served
    fs.unlinkSync(path.join(F.old, 'docs/devteam/run/cache/artifacts-landed.json'));
    assert.match(JSON.parse(F.ok(F.old, ['artifacts', '--json'])).find((a) => a.slug === 'margins').error, /unknown key "private"/);
    fs.writeFileSync(kitFile, src);
    const healed = JSON.parse(F.ok(F.old, ['artifacts', '--json'])).find((a) => a.slug === 'margins');
    assert.deepEqual([healed.error, healed.private], [null, true]);
  } finally { F.done(); }
});

test('clearing the private flag is the owner\'s: refused at merge without an answer linking the artifact, allowed with one', () => {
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
    // an owner's yes that doesn't link it approves nothing here
    const ask = (q, links) => /q-\d+-\d+-supervisor/.exec(F.ok(F.old, ['ask', '--class', 'governance-edit', '--question', q, '--recommendation', 'Yes', '--options', 'Yes', 'No', ...(links ? ['--links', JSON.stringify(links)] : [])], SUP))[0];
    const other = ask('May the supervisor change the agent command?');
    F.ok(F.old, ['answer', other, 'Yes']);
    const r1 = merge('artifact-margins', '--dry-run', '--approved', other);
    refused(r1, /margins: clears "private", which only the owner does/);
    assert.match(said(r1), new RegExp(`${other} doesn't link the artifact margins`));
    // linked but declined: merge refuses that answer, and check-pr's rule (check-ticket's too) counts no such answer
    const no = ask('May the margins page be published one day?', [{ title: 'The margins', artifact: 'margins' }]);
    F.ok(F.old, ['answer', no, 'No']);
    refused(merge('artifact-margins', '--dry-run', '--approved', no), /answered "No", not its recommendation/);
    refused(merge('artifact-margins', '--dry-run'), /margins: clears "private", which only the owner does/);
    // the owner's yes to a question linking it: allowed
    const yes = ask('May the margins page stop being private?', [{ title: 'The margins', artifact: 'margins' }]);
    F.ok(F.old, ['answer', yes, 'Yes']);
    const r2 = merge('artifact-margins', '--approved', yes);
    assert.equal(r2.status, 0, said(r2));
    F.g(['fetch', '-q', 'origin'], F.old);
    assert.equal(JSON.parse(F.g(['show', `origin/main:${ARTS}/margins/artifact.json`], F.old)).private, undefined, 'landed: no longer private');
  } finally { F.done(); }
});

test('the Library offers a private artifact nothing that publishes: only Unpublish for a copy the box still serves, or Forget', () => {
  const html = fs.readFileSync(path.join(kit, 'dashboard/index.html'), 'utf8');
  const block = (name) => html.slice(html.indexOf(`/* ${name} start */`), html.indexOf(`/* ${name} end */`));
  const ctx = vm.createContext({});
  vm.runInContext(`${block('preview-cards')}\n${block('public-states')}\n;globalThis.publicState = publicState;`, ctx);
  const me = { project: 'alpha', root: '/srv/alpha', port: 4321 };
  const box = (artifacts) => ({ alpha: { root: '/srv/alpha', port: 4321, artifacts } });
  const st = (a, pub) => { const r = ctx.publicState(a, pub, me); return [r.state, [...r.actions]]; };
  const priv = { slug: 'margins', tree: 't1', private: true, published: null };
  assert.deepEqual(st({ ...priv, private: false }, box({})), ['none', ['publish']], 'not private: Make public');
  assert.deepEqual(st(priv, box({})), ['none', []]);
  assert.deepEqual(st({ ...priv, published: { tree: 't1' } }, box({})), ['none', ['forget']], 'a stale record: Forget, never Restore');
  assert.deepEqual(st({ ...priv, published: { tree: 't0' } }, box({ margins: 't0' })), ['public', ['unpublish']], 'still served: only Unpublish');
});
