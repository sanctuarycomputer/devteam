// kit-139: project/self.md, what the project is; plain since kit-862 (self@2, its own checks in
// test/self-plain.test.mjs and test/self-plain-cases.test.mjs; a version 1 file on main still validates). The supervisor drafts it from the code and
// the strategy; the strategy links it rather than restating it. self show and self check read it,
// validate refuses one that breaks the contract, a part's path is checked at the draft only (on main a
// missing one raises self-drift), a capitalised word that main's strategy and dependency files don't
// contain holds a draft on a repo not known to be private until the supervisor names it on its chore
// (--names-checked), and metrics raises self-unlinked and self-missing. Each assertion names its
// check (C1…) in the spec's acceptance table.
// kit-1209: split from test/self.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, kit as KIT, write } from './lib/kit.mjs';
import { fixture, SUP } from './lib/next-step-fixture.mjs';


const P = 'docs/devteam/project';
const SELF = `${P}/self.md`;
const STRAT = `${P}/strategy.md`;
const world2 = (f) => fs.readFileSync(new URL(`./fixtures/world2/${f}`, import.meta.url), 'utf8');
// the plain self.md (self@2) and its strategy; version 1's self.md
const SELF_MD = world2('self.md');
const STRATEGY = world2('strategy.md');
// the paths the plain self.md's parts link (cases.json's, its docs/ the fixture's docs/devteam/), and version 1's, as files on main
const PARTS = Object.fromEntries(JSON.parse(world2('cases.json')).paths.map((p) => [`docs/devteam/${p.slice('docs/'.length)}`, 'x\n']));
const SRC = fs.readFileSync(path.join(KIT, 'scripts', 'devteam.mjs'), 'utf8');
// self.md with a paragraph added
const withProse = (extra) => SELF_MD.replace('It controls its code', `${extra}\n\nIt controls its code`);

// A fixture project: main holds strategy (null: init's template), self.md (null: none) and the
// parts' files; a gh on PATH answers `gh repo view acme/quillmark` with the visibility set (unknown, or
// any other repo: it fails).
function proj(name, { strategy = STRATEGY, self = SELF_MD, files = PARTS, visibility = 'unknown' } = {}) {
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
const logLines = (W) => { const d = path.join(W.old, 'docs/devteam/run/log'); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))) : []; };
// Each check is a subtest of its fixture's test, so one red check leaves the next to run (and be
// seen red on its own).
const withProject = (name, opts, body) => async (t) => {
  const W = proj(name, opts);
  try { await body(W, (title, fn) => t.test(title, fn)); } finally { W.done(); }
};


test('a part\'s path is checked at the draft only: self check, chore pr, check-pr and merge --chore (DW3)', withProject('self-paths', { visibility: 'private' }, async (W, check) => {
  await check('C9 self check refuses a part whose path is gone from the working tree', () => {
    fs.rmSync(path.join(W.old, 'docs/devteam/services'), { recursive: true, force: true });
    const c = W.run(['self', 'check']);
    W.g(['checkout', '--', 'docs/devteam/services'], W.old);
    assert.notEqual(c.status, 0, `C9 self check refuses a part whose path is gone\n${c.text}`);
    assert.match(c.out, /error: self\.md: part link \.\.\/services\/sync\/ points to nothing/, 'C9 self check names the part link');
    const ok = W.run(['self', 'check']);
    assert.equal(ok.status, 0, `C9 self check passes while every part's path is there\n${ok.text}`);
  });
  await check('C32 a part link is resolved alike on disk and in git: "./../app/", "../services//sync/" and "../../" exist', () => {
    const dots = withProse('Its parts also read as [the app](./../app/), [the sync service](../services//sync/) and [the whole repo](../../).');
    write(path.join(W.old, SELF), dots);
    const c = W.run(['self', 'check']);
    assert.equal(c.status, 0, `C32 self check passes links that exist, spelled with . and //\n${c.text}`);
    const q = W.chorePr('dots', (w) => write(path.join(w, SELF), dots));
    assert.equal(q.status, 0, `C32 chore pr pushes them\n${q.text}`);
    W.g(['checkout', '--', SELF], W.old);
    write(path.join(W.old, SELF), withProse('Its app is also [the App](../App/).'));
    const k = W.run(['self', 'check']);
    W.g(['checkout', '--', SELF], W.old);
    assert.match(k.out, /error: self\.md: part link \.\.\/App\/ points to nothing/, `C32 a path is matched with its case, as git reads it, on any disk\n${k.out}`);
  });
  let p = null;
  await check('C10 chore pr refuses a self.md whose part\'s path is gone at its head, even on a private repo, and pushes nothing', () => {
    p = W.chorePr('gone', (w) => { W.rmPath(w, 'docs/devteam/services'); write(path.join(w, SELF), withProse('It also keeps a log.')); });
    assert.notEqual(p.status, 0, `C10 chore pr refuses a self.md whose part's path is gone\n${p.text}`);
    assert.match(p.text, /self\.md: part link \.\.\/services\/sync\/ points to nothing/, 'C10 chore pr names the part link');
    assert.equal(p.pushed(), false, 'C10 chore pr pushes nothing');
  });
  // the branch as pushed by hand: check-pr and merge --chore refuse it too
  const sha = (() => { const w = path.join(W.old, '.worktrees', 'chore-gone'); W.g(['add', '-A'], w); W.g(['commit', '-qm', 'by hand', '--allow-empty'], w); W.g(['push', '-qf', 'origin', 'chore-gone'], w); write(path.join(W.old, 'docs/devteam/run/pr/chore-gone.md'), '# chore-gone: x\n\n## One-way doors\n\nNone.\n'); return W.g(['rev-parse', 'HEAD'], w); })();
  await check('C11 check-pr refuses a PR changing self.md whose part\'s path is gone at the head', () => {
    const k = W.checkPr('chore-gone', sha);
    assert.notEqual(k.status, 0, `C11 check-pr refuses it\n${k.text}`);
    assert.match(k.text, /self\.md breaks self@2 at [0-9a-f]{12}: part link \.\.\/services\/sync\/ points to nothing/, 'C11 check-pr names it');
  });
  await check('C11 merge --chore names it too', () => {
    const m = W.run(['merge', '--chore', 'gone', '--dry-run']);
    assert.match(m.text, /self\.md breaks self@2 at [0-9a-f]{12}: part link \.\.\/services\/sync\/ points to nothing/, `C11 merge --chore names it\n${m.text}`);
  });
}));

test('on main a part\'s path gone fails nothing: the refactor passes check-pr and metrics raises self-drift once per path (DW3)', withProject('self-drift', { visibility: 'private' }, async (W, check) => {
  await check('C12 a refactor deleting parts\' paths passes check-pr and validate, and metrics raises self-drift once per path', () => {
    assert.deepEqual(W.findings('self-drift'), [], 'C12 no self-drift while every part\'s path is on main');
    const sha = W.branchOf('chore-refactor', (w) => { W.rmPath(w, 'docs/devteam/services'); W.rmPath(w, 'docs/devteam/plugin api'); write(path.join(w, 'docs/devteam/web/sync.js'), 'moved\n'); });
    const k = W.checkPr('chore-refactor', sha);
    assert.equal(k.status, 0, `C12 a refactor deleting a part's path, self.md untouched, passes check-pr\n${k.text}`);
    W.onMain({ 'docs/devteam/services': null, 'docs/devteam/plugin api': null, 'docs/devteam/web/sync.js': 'moved\n' }, 'refactor');
    assert.doesNotMatch(W.run(['validate']).out, /self\.md/, 'C12 validate says nothing of a part\'s path on main');
    const f = W.findings('self-drift');
    assert.deepEqual(f.map((x) => [x.severity, x.subject, x.key]).sort(), [['low', 'self', 'docs/devteam/plugin api/index.js'], ['low', 'self', 'docs/devteam/services/sync']], `C12 self-drift, low, subject self, once per missing path, keyed by it\n${JSON.stringify(f)}`);
    assert.match(f[0].detail, /part link \.\.\/(services\/sync\/|plugin%20api\/index\.js#top) points to nothing on main/, 'C12 the detail names the path');
  });
  await check('C28 observe-metrics records each self-drift path as its own observation, its source_key carrying the finding\'s key', () => {
    W.ok(['observe-metrics']);
    const keys = logLines(W).filter((o) => o.type === 'observation' && o.kind === 'self-drift').map((o) => o.source_key).sort();
    assert.deepEqual(keys, ['metrics:self-drift:self:docs/devteam/plugin api/index.js', 'metrics:self-drift:self:docs/devteam/services/sync'], `C28 one observation per path\n${JSON.stringify(keys)}`);
  });
}));

test('the names rule: self check warns on a capitalised word main\'s strategy and dependency files lack (DW4)', withProject('self-names', {}, async (W, check) => {
  W.onMain({ 'package.json': '{ "dependencies": { "ferrous": "1.0.0" } }\n', Gemfile: 'gem "inkpad"\n', 'requirements.txt': 'quillsync==1.2\n' });
  await check('C13 the fixture self.md, naming only what the strategy names, draws no names warning', () => {
    const c = W.run(['self', 'check']);
    assert.equal(c.status, 0, `C13 self check passes the fixture\n${c.text}`);
    assert.doesNotMatch(c.out, /warning: self\.md: "/, 'C13 no names warning');
  });
  await check('C13 self check warns once per word main\'s strategy.md and dependency files lack, not a sentence\'s first word; code, links and comments count; the whole text is read', () => {
    // Postwick is in the working tree's strategy but not main's
    write(path.join(W.old, STRAT), `${STRATEGY}\nMail goes through Postwick.\n`);
    write(path.join(W.old, SELF), withProse('Brightline hosts it. It mails through Postwick, Inkpad and Quillsync, and `Zephyr` runs it.\n\nThe notes sync through\nBrightline today. Its [Vellum plugins](../app/) keep notes through Postwick and Ferrous, and it does not control Stripe.'));
    const c = W.run(['self', 'check']);
    assert.equal(c.status, 0, `C13 a names warning leaves self check's exit at 0\n${c.text}`);
    const warned = [...c.out.matchAll(/warning: self\.md: "([^"]+)" \(([^)]+)\)/g)].map((m) => `${m[1]} ${m[2]}`);
    assert.deepEqual(warned, ['Postwick prose', 'Zephyr prose', 'Brightline prose', 'Vellum prose', 'Stripe prose'], `C13 the words warned, each at its first place (code is public too)\n${c.out}`);
  });
  await check('C13b every word of a part\'s name and of what it controls or not counts, its first too, where a plain draft puts them: a heading, a list item (final-1b F1)', () => {
    write(path.join(W.old, SELF), withProse('## Vellum plugins\n\nThey extend [the app](../app/).\n\nIt does not control:\n\n- Stripe, which takes payments\n- **Garnock** storage'));
    const c = W.run(['self', 'check']);
    W.g(['checkout', '--', SELF], W.old);
    assert.equal(c.status, 0, `C13b a names warning leaves self check's exit at 0\n${c.text}`);
    const warned = [...c.out.matchAll(/warning: self\.md: "([^"]+)" \(([^)]+)\)/g)].map((m) => `${m[1]} ${m[2]}`);
    assert.deepEqual(warned, ['Vellum prose', 'Stripe prose', 'Garnock prose'], `C13b a part's name and what it does not control, each word counted\n${c.out}`);
  });
  await check('C18 one function, unknownNames, in the self-model region, says which words', () => {
    assert.equal((SRC.match(/\nfunction unknownNames\(/g) ?? []).length, 1, 'C18 unknownNames is defined once');
    assert.match(SRC, /\/\* self-model start \*\/[\s\S]*\nfunction unknownNames\([\s\S]*\/\* self-model end \*\//, 'C18 inside the self-model region');
  });
}));

test('the names hold: chore pr refuses a self.md draft on a public or unknown repo until --names-checked names each word (DW4)', withProject('self-hold', { visibility: 'public' }, async (W, check) => {
  const draft = (w) => write(path.join(w, SELF), withProse('It mails through Postwick, and it does not control Stripe.'));
  await check('C14 on a public repo chore pr refuses while a warning stands, listing each word, and pushes nothing', () => {
    const p = W.chorePr('a', draft);
    assert.notEqual(p.status, 0, `C14 chore pr refuses on a public repo while a warning stands\n${p.text}`);
    assert.match(p.text, /this repo is public/, 'C14 says the repo is public');
    assert.match(p.text, /"Postwick" \(prose\)/, 'C14 lists Postwick');
    assert.match(p.text, /"Stripe" \(prose\)/, 'C14 lists Stripe');
    assert.equal(p.pushed(), false, 'C14 chore pr pushes nothing');
  });
  await check('C34 a refused chore pr undoes its own commit, so rewording the draft clears it and the word is never pushed', () => {
    const r = W.chorePr('e', draft);
    assert.notEqual(r.status, 0, 'C34 refused first');
    const again = W.chorePr('e', (w) => write(path.join(w, SELF), withProse('It also keeps a log.')));
    assert.equal(again.status, 0, `C34 the reworded draft pushes\n${again.text}`);
    assert.doesNotMatch(W.g(['log', '-p', 'origin/main..origin/chore-e', '--', SELF], W.old), /Postwick|Stripe/, 'C34 no pushed commit carries the refused words');
  });
  await check('C29 the visibility chore pr read is recorded under run/ for metrics', () => {
    const f = path.join(W.old, 'docs/devteam/run/repo-visibility.json');
    assert.ok(fs.existsSync(f), 'C29 chore pr records the visibility it read in run/repo-visibility.json');
    const rec = JSON.parse(fs.readFileSync(f, 'utf8'));
    assert.equal(rec.visibility, 'public', 'C29 run/repo-visibility.json holds the last answer');
    assert.ok(!Number.isNaN(Date.parse(rec.at)), 'C29 with when it was read');
  });
  await check('C15 --names-checked naming only some words is refused, naming the rest', () => {
    const part = W.chorePr('a', () => {}, ['--names-checked', 'Stripe']);
    assert.notEqual(part.status, 0, `C15 --names-checked naming only some words is refused\n${part.text}`);
    assert.match(part.text, /"Postwick" \(prose\)/, 'C15 it lists the word left unnamed');
    assert.doesNotMatch(part.text, /"Stripe" \(prose/, 'C15 and not the one named');
    assert.equal(part.pushed(), false, 'C15 nothing pushed');
  });
  await check('C15 --names-checked naming every word pushes, and logs a names-checked act on the chore', () => {
    const all = W.chorePr('a', () => {}, ['--names-checked', 'Stripe,Postwick']);
    assert.equal(all.status, 0, `C15 --names-checked naming every word pushes\n${all.text}`);
    assert.equal(all.pushed(), true, 'C15 pushed');
    const acts = logLines(W).filter((o) => o.type === 'act' && o.class === 'names-checked');
    assert.deepEqual(acts.map((a) => [a.scope, [...a.refs].sort()]), [['self', ['chore-a', 'name:Postwick', 'name:Stripe']]], `C15 the words are logged on the chore\n${JSON.stringify(acts)}`);
  });
  await check('C14 unknown visibility holds the same', () => {
    W.setVisibility('unknown');
    const u = W.chorePr('b', draft);
    assert.notEqual(u.status, 0, `C14 chore pr refuses when the repo's visibility is unknown\n${u.text}`);
    assert.match(u.text, /visibility is unknown/, 'C14 and says why');
    assert.match(u.text, /"Postwick" \(prose\)/, 'C14 listing the word');
    assert.equal(u.pushed(), false, 'C14 nothing pushed');
  });
  await check('C31 a word in an earlier commit of the chore holds it, though the head rewords it out: chore pr and check-pr read every self.md blob since the merge base', () => {
    W.setVisibility('public');
    const w = path.join(W.old, '.worktrees', 'chore-d');
    W.ok(['chore', 'start', 'd']);
    draft(w);
    W.g(['add', '-A'], w);
    W.g(['commit', '-qm', 'first draft, naming them'], w);
    const p = W.chorePr('d', () => write(path.join(w, SELF), withProse('It also keeps a log.')));
    assert.notEqual(p.status, 0, `C31 chore pr refuses: the first commit's self.md names Postwick and Stripe\n${p.text}`);
    assert.match(p.text, /"Postwick" \(prose\)/, 'C31 chore pr lists the word from the earlier commit');
    assert.match(p.text, /that commit is not pushed yet: drop it from the branch/, 'C31 chore pr says the earlier commit is not pushed yet');
    assert.equal(p.pushed(), false, 'C31 nothing pushed');
    W.g(['push', '-q', 'origin', 'chore-d'], w);
    write(path.join(W.old, 'docs/devteam/run/pr/chore-d.md'), '# chore-d: x\n\n## One-way doors\n\nNone.\n');
    const k = W.checkPr('chore-d', W.g(['rev-parse', 'HEAD'], w));
    assert.notEqual(k.status, 0, `C31 check-pr refuses it too\n${k.text}`);
    assert.match(k.text, /names "Postwick" \(prose\)/, 'C31 check-pr lists the word from the earlier commit');
    assert.equal((SRC.match(/\nfunction draftBlobs\(/g) ?? []).length, 1, 'C31 draftBlobs is defined once');
    assert.match(SRC, /\/\* self-model start \*\/[\s\S]*\nfunction draftBlobs\([\s\S]*\/\* self-model end \*\//, 'C31 inside the self-model region');
  });
  await check('C16 on a private repo chore pr pushes, printing each warning', () => {
    W.setVisibility('private');
    const q = W.chorePr('c', draft);
    assert.equal(q.status, 0, `C16 chore pr pushes on a private repo\n${q.text}`);
    assert.match(q.text, /"Postwick" \(prose\)/, 'C16 and still prints each warning');
    assert.equal(q.pushed(), true, 'C16 pushed');
  });
  await check('C34 a refusal undoes only a commit chore pr made: a draft committed by hand stays the head', () => {
    W.setVisibility('public');
    const w = path.join(W.old, '.worktrees', 'chore-f');
    W.ok(['chore', 'start', 'f']);
    draft(w);
    W.g(['add', '-A'], w);
    W.g(['commit', '-qm', 'the draft, by hand'], w);
    const hand = W.g(['rev-parse', 'HEAD'], w);
    const p = W.chorePr('f', () => {});
    assert.notEqual(p.status, 0, `C34 chore pr refuses the hand-committed draft\n${p.text}`);
    assert.equal(p.sha(), hand, 'C34 the hand commit is still the head');
    assert.equal(p.pushed(), false, 'C34 nothing pushed');
  });
  await check('C14 a gh that hangs past DEVTEAM_GH_TIMEOUT_MS reads as unknown, and chore pr refuses within 10 s', () => {
    W.setSlow(true);
    const at = Date.now();
    const p = W.chorePr('g', draft, [], { ...W.ENV, DEVTEAM_GH_TIMEOUT_MS: '500' });
    const took = Date.now() - at;
    W.setSlow(false);
    assert.notEqual(p.status, 0, `C14 chore pr refuses when gh hangs\n${p.text}`);
    assert.match(p.text, /visibility is unknown/, 'C14 a hung gh reads as unknown');
    assert.ok(took < 10000, `C14 chore pr refused within 10 s (took ${took} ms)`);
    assert.equal(p.pushed(), false, 'C14 nothing pushed');
  });
}));

test('the names hold reads only the self.md blobs a chore introduces: main\'s, merged in, are not the chore\'s (DW4)', withProject('self-merges', { self: null, visibility: 'public' }, async (W, check) => {
  const w = path.join(W.old, '.worktrees', 'chore-m');
  W.ok(['chore', 'start', 'm']);
  write(path.join(w, `${P}/designs/n.md`), 'n\n');
  W.g(['add', '-A'], w);
  W.g(['commit', '-qm', 'a note'], w);
  // main gains a self.md naming Vellum (no word of the strategy), the chore merges it, main changes it, the chore merges again
  const vellum = SELF_MD.replace('It controls its code', 'It renders through Vellum.\n\nIt controls its code');
  const merges = [];
  for (const text of [vellum, vellum.replace('It renders through Vellum.', 'It renders through Vellum, page by page.')]) {
    W.onMain({ [SELF]: text }, 'self.md');
    W.g(['fetch', '-q', 'origin', 'main'], w);
    W.g(['merge', '-q', '--no-edit', 'origin/main'], w);
    merges.push(W.g(['rev-parse', 'HEAD'], w));
  }
  await check('C31 a chore that only merges main\'s self.md changes no self.md: chore pr pushes on a public repo', () => {
    const p = W.chorePr('m', () => {});
    assert.equal(p.status, 0, `C31 draftBlobs is empty for main's blobs merged in\n${p.text}`);
    assert.equal(p.pushed(), true, 'C31 pushed');
  });
  await check('C31 once the chore edits self.md, the hold lists the head\'s word and names neither merge commit', () => {
    const p = W.chorePr('m', (wt) => write(path.join(wt, SELF), fs.readFileSync(path.join(wt, SELF), 'utf8').replace('It controls its code', 'It keeps a log.\n\nIt controls its code')));
    assert.notEqual(p.status, 0, `C31 chore pr refuses the edited draft\n${p.text}`);
    assert.match(p.text, /"Vellum" \(prose\)/, 'C31 it lists Vellum at the head');
    assert.doesNotMatch(p.text, /"Vellum" \(prose\) in /, 'C31 as the head\'s word, not an earlier commit\'s');
    for (const m of merges) assert.doesNotMatch(p.text, new RegExp(m.slice(0, 12)), `C31 no line names the merge commit ${m.slice(0, 12)}`);
  });
}));

test('check-pr holds any PR changing self.md on a public repo, chore, plan or ticket, and warns on unknown (DW4)', withProject('self-checkpr', { visibility: 'private' }, async (W, check) => {
  const draft = (w) => write(path.join(w, SELF), SELF_MD.replace('It controls its code', 'It mails through Postwick.\n\nIt controls its code'));
  const plain = W.chorePr('plain', (w) => write(path.join(w, `${P}/designs/n.md`), 'n\n'));
  const baseline = W.checkPr('chore-plain', plain.sha()).status;
  assert.equal(baseline, 0, 'check-pr passes a chore changing only a note');
  const unnamed = W.chorePr('unnamed', draft);
  const named = W.chorePr('named', draft, ['--names-checked', 'Postwick']);
  const G = W.goal('Billing', 1);
  W.feature('billing', G);
  W.ticket('billing-01-a', 'billing');
  const planSha = W.branchOf('plan/billing', draft);
  const ticketSha = W.branchOf('ticket/billing-01-a', draft);
  W.setVisibility('public');
  await check('C17 on a public repo check-pr refuses a chore whose words its --names-checked did not name', () => {
    const u = W.checkPr('chore-unnamed', unnamed.sha());
    assert.notEqual(u.status, 0, `C17 check-pr refuses it\n${u.text}`);
    assert.match(u.text, /^fail: .*names "Postwick" \(prose\)/m, 'C17 check-pr fails on the word, not only warns');
  });
  await check('C17 a chore that logged --names-checked for each word passes', () => {
    const n = W.checkPr('chore-named', named.sha());
    assert.equal(n.status, baseline, `C17 it passes\n${n.text}`);
  });
  await check('C17 a plan or ticket PR changing self.md on a public repo is refused, and clears only by rewording', () => {
    for (const [ref, sha] of [['plan/billing', planSha], ['ticket/billing-01-a', ticketSha]]) {
      const r = W.checkPr(ref, sha);
      assert.match(r.text, /^fail: .*names "Postwick" \(prose\)[^\n]*reword/m, `C17 ${ref} fails on the word, and clears only by rewording\n${r.text}`);
    }
  });
  await check('C17 a names-checked act naming a plan clears nothing: only a chore\'s acts count', () => {
    W.ok(['act', '--class', 'names-checked', '--scope', 'self', '--refs', 'plan-billing', 'name:Postwick', '--', 'checked the names Postwick by hand']);
    const r = W.checkPr('plan/billing', planSha);
    assert.match(r.text, /^fail: .*names "Postwick" \(prose\)/m, `C17 the plan PR still fails on the word\n${r.text}`);
  });
  await check('C33 merge --chore holds the same: it lists the unchecked word on a public repo', () => {
    const m = W.run(['merge', '--chore', 'unnamed', '--dry-run']);
    assert.match(m.text, /^(?!warn).*names "Postwick" \(prose\)/m, `C33 merge --chore refuses on it (a line that is no warning)\n${m.text}`);
  });
  await check('C17 on unknown visibility check-pr warns, its exit unchanged', () => {
    W.setVisibility('unknown');
    const w = W.checkPr('chore-unnamed', unnamed.sha());
    assert.match(w.text, /^warn: .*names "Postwick" \(prose\)/m, `C17 check-pr warns\n${w.text}`);
    assert.doesNotMatch(w.text, /^fail: .*names "Postwick"/m, 'C17 and does not fail on it');
    assert.equal(w.status, baseline, 'C17 and its exit is unchanged');
  });
}));
