// kit-139: project/self.md, what the project is; plain since kit-862 (self@2, its own checks in
// test/self-plain.test.mjs and test/self-plain-cases.test.mjs; a version 1 file on main still validates). The supervisor drafts it from the code and
// the strategy; the strategy links it rather than restating it. self show and self check read it,
// validate refuses one that breaks the contract, a part's path is checked at the draft only (on main a
// missing one raises self-drift), a capitalised word that main's strategy and dependency files don't
// contain holds a draft on a repo not known to be private until the supervisor names it on its chore
// (--names-checked), and metrics raises self-unlinked and self-missing. Each assertion names its
// check (C1…) in the spec's acceptance table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, kit as KIT, write } from './lib/kit.mjs';
import { fixture, SUP } from './lib/next-step-fixture.mjs';
import { checkSelf as refCheckSelf } from './fixtures/world2/check.mjs';


const P = 'docs/devteam/project';
const SELF = `${P}/self.md`;
const STRAT = `${P}/strategy.md`;
const EXT = `${P}/exterior.md`;
const world = (f) => fs.readFileSync(new URL(`./fixtures/world/${f}`, import.meta.url), 'utf8');
const world2 = (f) => fs.readFileSync(new URL(`./fixtures/world2/${f}`, import.meta.url), 'utf8');
// the plain self.md (self@2) and its strategy; version 1's self.md
const SELF_MD = world2('self.md');
const STRATEGY = world2('strategy.md');
const V1 = world('self.md');
const CASES = JSON.parse(world('invalid/cases.json')).filter((c) => c.file.startsWith('self-'));
// the paths the plain self.md's parts link (cases.json's, its docs/ the fixture's docs/devteam/), and version 1's, as files on main
const PARTS = Object.fromEntries(JSON.parse(world2('cases.json')).paths.map((p) => [`docs/devteam/${p.slice('docs/'.length)}`, 'x\n']));
const V1_PARTS = { 'app/main.js': 'app\n', 'app/plugins/api.js': 'api\n', 'sync/server.js': 'sync\n', 'deploy/sync.yml': 'deploy\n' };
const SRC = fs.readFileSync(path.join(KIT, 'scripts', 'devteam.mjs'), 'utf8');
const re = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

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
// Each check is a subtest of its fixture's test, so one red check leaves the next to run (and be
// seen red on its own).
const withProject = (name, opts, body) => async (t) => {
  const W = proj(name, opts);
  try { await body(W, (title, fn) => t.test(title, fn)); } finally { W.done(); }
};


// whether a path is in the fixture repo's working tree by exact case ('' the root)
const hasIn = (root) => (p) => { let dir = root; for (const x of p === '' ? [] : p.split('/')) { let n; try { n = fs.readdirSync(dir); } catch { return false; } if (!n.includes(x)) return false; dir = path.join(dir, x); } return true; };

test('self show, dashboard-data, search and governance read main\'s self.md (DW1)', withProject('self-show', {}, async (W, check) => {
  await check('C1 self show prints main\'s self.md as it is', () => {
    const s = W.run(['self', 'show']);
    assert.equal(s.status, 0, `C1 self show exits 0\n${s.text}`);
    assert.ok(s.out.includes(SELF_MD.trim()), `C1 self show prints the document\n${s.out}`);
  });
  // kit-868: self show takes no --json; it refuses, whatever main holds, and prints nothing
  const refusesJson = (what) => {
    const j = W.run(['self', 'show', '--json']);
    assert.equal(j.status, 1, `C2 self show --json exits 1 ${what}\n${j.text}`);
    assert.equal(j.out, '', `C2 self show --json prints nothing on stdout ${what}\n${j.text}`);
    assert.match(j.err, /self show takes no --json: it prints main's self\.md as it is \(usage: self show \| self check\)/, `C2 self show --json says why and the usage ${what}\n${j.err}`);
  };
  await check('C2 self show takes no --json: it refuses for a plain self.md and a version 1 one (kit-868)', () => {
    refusesJson('for a plain self.md');
    W.onMain({ [SELF]: V1, ...V1_PARTS }, 'version 1');
    refusesJson('for a version 1 self.md');
  });
  await check('C3 dashboard-data carries no self key, for a version 1 self.md on main too (kit-868)', () => {
    W.onMain({ [SELF]: V1, ...V1_PARTS }, 'version 1'); // its own state: C2 may have stopped before landing it
    const d = json(W.ok(['dashboard-data']));
    assert.ok(Array.isArray(d.tickets), 'C3 dashboard-data is the whole data');
    assert.ok(!Object.hasOwn(d, 'self'), `C3 dashboard-data has no self key for a version 1 self.md on main: ${JSON.stringify(d.self)}`);
    W.onMain({ [SELF]: SELF_MD }, 'plain again');
    assert.ok(!Object.hasOwn(json(W.ok(['dashboard-data'])), 'self'), 'C3 dashboard-data has no self key for a plain self.md');
  });
  await check('C4 search finds a word of self.md', () => {
    const hits = json(W.ok(['search', 'long notes', '--json'])).results.map((r) => r.id);
    assert.ok(hits.some((id) => /^self\.md(#|$)/.test(id)), `C4 search finds a word of self.md\n${JSON.stringify(hits)}`);
  });
  await check('C5 governance lists self.md between strategy.md and exterior.md, written, titled Self', () => {
    const gov = json(W.ok(['governance', '--json'])).files.filter((r) => r.group === 'project');
    assert.deepEqual(gov.map((r) => r.path), [STRAT, SELF, EXT], 'C5 governance lists self.md between strategy.md and exterior.md');
    const row = gov.find((r) => r.path === SELF);
    assert.deepEqual([row?.title, row?.written, row?.state], ['Self', true, null], 'C5 self.md on main is written, titled from its heading');
  });
}));

test('a project without self.md: show says not drafted yet, check and validate pass, data and governance say so (DW1, DW2)', withProject('self-none', { self: null }, async (W, check) => {
  await check('C8 self show says self.md is not drafted yet', () => {
    const s = W.run(['self', 'show']);
    assert.equal(s.status, 0, `C8 self show exits 0 with no self.md\n${s.text}`);
    assert.match(s.out, /self\.md is not drafted yet/, 'C8 self show says self.md is not drafted yet');
    const j = W.run(['self', 'show', '--json']);
    assert.equal(j.status, 1, `C8 self show --json refuses with no self.md too (kit-868)\n${j.text}`);
  });
  await check('C8 self check and validate pass with no self.md', () => {
    const c = W.run(['self', 'check']);
    assert.equal(c.status, 0, `C8 self check passes with no self.md\n${c.text}`);
    assert.match(c.out, /self\.md is not drafted yet/, 'C8 self check says there is nothing to check');
    assert.doesNotMatch(W.run(['validate']).out, /self\.md/, 'C8 validate says nothing about a missing self.md');
  });
  await check('C3 dashboard-data has no self key with no self.md', () => {
    assert.ok(!Object.hasOwn(json(W.ok(['dashboard-data'])), 'self'), 'C3 dashboard-data has no self key with no self.md (kit-868)');
  });
  await check('C5 governance lists self.md as not written yet', () => {
    const row = json(W.ok(['governance', '--json'])).files.find((r) => r.path === SELF);
    assert.deepEqual([row?.title, row?.written, row?.state], ['Self', false, 'not written yet'], 'C5 governance lists self.md as not written yet');
  });
}));

test('self check and validate refuse every self case in test/fixtures/world/invalid/ (DW2)', withProject('self-invalid', {}, async (W, check) => {
  await check('C6 self check refuses each version 1 case as a draft, saying why as self@2 does', () => {
    for (const c of CASES) {
      const text = world(`invalid/${c.file}`);
      write(path.join(W.old, SELF), text);
      const r = W.run(['self', 'check']);
      assert.notEqual(r.status, 0, `C6 self check refuses ${c.file}\n${r.text}`);
      for (const e of refCheckSelf(text, { root: P, has: hasIn(W.old) }).errors) assert.ok(r.out.includes(`error: self.md: ${e}`), `C6 self check says "${e}" for ${c.file}\n${r.out}`);
    }
    // a self.md saved with CRLF line ends is the same document
    write(path.join(W.old, SELF), SELF_MD.replace(/\n/g, '\r\n'));
    const crlf = W.run(['self', 'check']);
    assert.equal(crlf.status, 0, `C6 self check passes the fixture with CRLF line ends\n${crlf.text}`);
  });
  await check('C7 validate refuses each self case, saying why: self@1\'s words for a block, self@2\'s for none', () => {
    for (const c of CASES) {
      write(path.join(W.old, SELF), world(`invalid/${c.file}`));
      const v = W.run(['validate']);
      assert.notEqual(v.status, 0, `C7 validate refuses ${c.file}\n${v.text}`);
      const why = c.file === 'self-no-block.md' ? 'no part' : c.expect;
      assert.match(v.out, new RegExp(`error: ${re(SELF)}: .*${re(why)}`), `C7 validate says why for ${c.file}\n${v.out}`);
    }
  });
  await check('C6 self show prints main\'s broken version 1 self.md as it is; C3 dashboard-data has no self key', () => {
    W.onMain({ [SELF]: world('invalid/self-no-parts.md') });
    const s = W.run(['self', 'show']);
    assert.equal(s.status, 0, `C6 self show prints it\n${s.text}`);
    assert.ok(s.out.includes(world('invalid/self-no-parts.md').trim()), 'C6 self show prints the document');
    assert.ok(!Object.hasOwn(json(W.ok(['dashboard-data'])), 'self'), 'C3 dashboard-data has no self key when main\'s self.md breaks the contract (kit-868)');
  });
}));

test('linksSelf: metrics raises self-unlinked and self-missing, and self check warns on an unlinked strategy (DW5, DW6)', async (t) => {
  const unlinked = STRATEGY.replace(/^What Quillmark is.*\n\n/m, '');
  const W = proj('self-links', { strategy: unlinked });
  const check = (title, fn) => t.test(title, fn);
  const one = (kind) => { const f = W.findings(kind); assert.ok(f.length <= 1, `${kind} once\n${JSON.stringify(f)}`); return f[0] ?? null; };
  try {
    await check('C19 self-unlinked: low, subject self, keyed by the strategy\'s blob, when main has self.md and a strategy not linking it', () => {
      const f = one('self-unlinked');
      assert.deepEqual([f?.severity, f?.subject, f?.key], ['low', 'self', W.blob(STRAT)], 'C19 self-unlinked raised');
    });
    await check('C24 self check warns when main has self.md and its strategy does not link it', () => {
      assert.match(W.run(['self', 'check']).out, /warning: main's strategy\.md does not link self\.md/, 'C24 self check warns');
    });
    await check('C19 what links self.md: an inline or reference link to self.md or ./self.md, outside a fenced block', () => {
      for (const [how, text, links] of [
        ['an inline link to self.md', `See [what it is](self.md).\n\n${unlinked}`, true],
        ['an inline link to ./self.md with a title', `See [what it is](./self.md "the Self").\n\n${unlinked}`, true],
        ['a reference link to ./self.md', `See [what it is][s].\n\n[s]: ./self.md\n\n${unlinked}`, true],
        ['a link to another self.md', `See [it](designs/self.md).\n\n${unlinked}`, false],
        ['a link inside a fenced block', `\`\`\`\n[it](./self.md)\n\`\`\`\n\n${unlinked}`, false],
      ]) {
        W.onMain({ [STRAT]: text }, how);
        assert.equal(one('self-unlinked') === null, links, `C19 ${how} ${links ? 'links' : 'does not link'} self.md`);
      }
    });
    await check('C19 no self-unlinked once main has no self.md; C20 self-missing then, its next step the link first', () => {
      W.onMain({ [STRAT]: unlinked, [SELF]: null }, 'no self.md');
      assert.equal(one('self-unlinked'), null, 'C19 no self-unlinked without self.md');
      const f = one('self-missing');
      assert.deepEqual([f?.severity, f?.subject, f?.key], ['high', 'self', W.blob(STRAT)], 'C20 self-missing: high (kit-814 K1), subject self, keyed by the strategy\'s blob');
      assert.match(f?.suggestion ?? '', /first[^;]*strategy-change[^;]*self\.md[\s\S]*then draft self\.md/i, `C20 unlinked: the link first, then the draft\n${f?.suggestion}`);
    });
    await check('C20 linked: self-missing\'s next step is the draft alone; none once main has self.md', () => {
      W.onMain({ [STRAT]: STRATEGY }, 'linked');
      const f = one('self-missing');
      assert.ok(f && !/strategy-change/.test(f.suggestion) && /draft self\.md/.test(f.suggestion), `C20 the draft alone\n${f?.suggestion}`);
      W.onMain({ [SELF]: SELF_MD }, 'drafted');
      assert.equal(one('self-missing'), null, 'C20 none once main has self.md');
    });
    await check('C21 one function, linksSelf, in the self-model region, decides the link', () => {
      assert.equal((SRC.match(/\nfunction linksSelf\(/g) ?? []).length, 1, 'C21 linksSelf is defined once');
      assert.match(SRC, /\/\* self-model start \*\/[\s\S]*\nfunction linksSelf\([\s\S]*\/\* self-model end \*\//, 'C21 inside the self-model region');
    });
  } finally { W.done(); }
});

// kit-814: self-missing is high, so wait brings it back, until the owner has been asked about the
// next step it names (the strategy-change link first, then self.md); medium while that question is open.
test('self-missing is high until the owner is asked about its next step, medium while that question is open (kit-814)', async (t) => {
  const unlinked = STRATEGY.replace(/^What Quillmark is.*\n\n/m, '');
  const W = proj('self-asked', { strategy: unlinked, self: null });
  const check = (title, fn) => t.test(title, fn);
  const severity = () => W.findings('self-missing').map((f) => f.severity);
  let n = 0;
  const O = W.ok(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test asks came from']).split('\n')[0].trim();
  const ask = (cls, rel, title, slug) => W.ok(['ask', '--question', `Approve this draft of ${title} (${++n})?`, '--recommendation', 'yes', '--stake', '3', '--urgency', '2',
    '--class', cls, '--reasons', 'owner-only', '--links', JSON.stringify([{ title, path: rel, ref: `chore-${slug}` }]), ...(cls === 'strategy-change' ? [] : ['--approves', `chore-${slug}`]), '--from', O]).trim();
  try {
    await check('K4 unlinked: an open self-change question is not the next step, so self-missing stays high', () => {
      assert.equal(W.chorePr('self', (w) => write(path.join(w, SELF), SELF_MD)).status, 0, 'K4 the self.md draft is on its chore');
      ask('self-change', SELF, 'The Self', 'self');
      assert.deepEqual(severity(), ['high'], 'K4 high: the strategy-change link comes first');
    });
    await check('K4 unlinked: medium while a strategy-change question about the link is open', () => {
      assert.equal(W.chorePr('link', (w) => write(path.join(w, STRAT), STRATEGY)).status, 0, 'K4 the linking strategy is on its chore');
      ask('strategy-change', STRAT, 'The strategy', 'link');
      assert.deepEqual(severity(), ['medium'], 'K4 medium while the owner reads the link');
    });
    await check('K5 linked: medium while the self-change question is open', () => {
      W.onMain({ [STRAT]: STRATEGY }, 'the link lands');
      assert.deepEqual(severity(), ['medium'], 'K5 medium: the self-change question is the next step, and it is open');
    });
    await check('K6 no strategy on main: no self-missing and no exterior-missing, even with self.md', () => {
      W.onMain({ [STRAT]: null }, 'no strategy');
      assert.deepEqual(W.findings('self-missing'), [], 'K6 no self-missing without a strategy');
      W.onMain({ [SELF]: SELF_MD }, 'self.md, still no strategy');
      assert.deepEqual(W.findings('exterior-missing'), [], 'K6 no exterior-missing without a strategy');
    });
  } finally { W.done(); }
});

test('init\'s strategy template links self.md in its opening lines; on the template no self finding fires (DW5, DW6)', withProject('self-template', { strategy: null, self: null }, async (W, check) => {
  const t = fs.readFileSync(path.join(W.old, STRAT), 'utf8');
  await check('C22 the template links self.md in its opening lines and asks for no description of the project', () => {
    const opening = t.split('\n').slice(0, 8).join('\n');
    assert.match(opening, /what it makes and its parts are in \[self\.md\]\(\.\/self\.md\); this page says why it exists/i, `C22 the opening says what is in self.md and what stays here\n${opening}`);
    assert.doesNotMatch(t, /<[^>]*(what (the|this) project is|describe the project)[^>]*>/i, 'C22 the template asks for no description of the project');
  });
  await check('C20 no self-missing while the strategy is init\'s template', () => {
    assert.deepEqual(W.findings('self-missing'), [], 'C20 none on the template');
  });
  await check('C22 the template\'s link counts: no self-unlinked with self.md on main', () => {
    W.onMain({ [SELF]: SELF_MD }, 'drafted on the template');
    const f = W.findings('self-unlinked');
    const m = json(W.ok(['metrics', '--json'])).findings.map((x) => x.kind);
    assert.ok(f.length === 0 && /self/.test(SRC.match(/const STRATEGY_MD = `[\s\S]*?`;/)?.[0] ?? '') && m.every((k) => k !== 'self-unlinked') && /\[self\.md\]\(\.\/self\.md\)/.test(t), 'C22 no self-unlinked on the linked template');
  });
  await check('K7 on the template, self.md on main and no exterior.md raise no exterior-missing (kit-814)', () => {
    assert.deepEqual(W.findings('exterior-missing'), [], 'K7 none while the strategy is the template, though it links self.md');
  });
  await check('C23 the comment directly above const STRATEGY_MD says the kit now reads it for the link to self.md', () => {
    const comment = /\nconst STRATEGY_TEMPLATE_MARK[^\n]*\n((?:\/\/[^\n]*\n)*)const STRATEGY_MD = /.exec(SRC)?.[1] ?? '';
    assert.match(comment, /reads it[^.]*link to self\.md|link to self\.md[^.]*reads it/i, `C23 the comment says so\n${comment}`);
  });
}));

test('help and supervisor.md say it (DW1, DW4, DW7)', async (t) => {
  await t.test('C27 HELP_OBSERVE lists self show and self check; HELP_GOALS lists chore pr --names-checked', () => {
    assert.match(SRC, /\n {2}self show {2,}[^\n]*\n {2}self check/, 'C27 HELP_OBSERVE lists self show and self check');
    const help = SRC.slice(SRC.indexOf('const HELP_OBSERVE')).split('\n').filter((l) => /^ {2}self (show|check)\b/.test(l));
    assert.equal(help.length, 2, `C27 two self lines\n${help.join('\n')}`);
    assert.doesNotMatch(help.join('\n'), /--json|dashboard/, `C27 neither self line names --json or the dashboard (kit-868)\n${help.join('\n')}`);
    assert.match(help[0], /^ {2}self show {2,}main's project\/self\.md[^\n]*printed as it is/, `C27 self show says it prints main's self.md as it is\n${help[0]}`);
    assert.match(help[1], /^ {2}self check {2,}the working tree's self\.md against self@2/, `C27 self check says it checks the draft against self@2\n${help[1]}`);
    assert.match(SRC, /chore pr <slug> --title t[^\n]*--names-checked/, 'C27 HELP_GOALS lists chore pr --names-checked');
  });
  const sup = fs.readFileSync(path.join(KIT, 'process', 'supervisor.md'), 'utf8');
  const mon = /\n### Monitoring\n([\s\S]*?)\n## /.exec(sup)?.[1] ?? '';
  for (const [what, pattern] of [
    ['the order: a strategy-change linking self.md, then self.md, then exterior.md', /strategy-change linking `?self\.md`?[^.]*(lacks|doesn't link|restates)[\s\S]{0,300}then `?self\.md`?[\s\S]{0,200}then `?exterior\.md`?/],
    ['from the code and the strategy', /from the code and the strategy/],
    ['what it is', /what (the project|it) is/],
    ['what it makes or does', /what it makes or does/],
    ['what it controls', /what it controls/],
    ['its parts, each linked to its folder or file (self@2)', /its parts, each part an inline link to its folder or file/],
    ['what it controls and what it touches but does not', /touches but does(n't| not)/],
    ['never a private person', /never a private person/],
    ['ask self-change', /self-change/],
    ['run self check before chore pr', /`self check`[^.]*before `chore pr`/],
    ['--names-checked', /--names-checked/],
    ['self-drift, self-unlinked and self-missing', /self-drift[\s\S]*self-unlinked[\s\S]*self-missing|self-missing[\s\S]*self-unlinked[\s\S]*self-drift/],
  ]) await t.test(`C26 supervisor.md Monitoring documents ${what}`, () => assert.match(mon, pattern, `C26 ${what}`));
  await t.test('C26 Drafting the Self holds no line on weights, scores, blobs or strategy quotes (kit-865)', () => {
    const para = /\*\*Drafting the Self\.\*\*\n([\s\S]*?)(?=\n\n|$)/.exec(mon)?.[1] ?? '';
    assert.ok(para, 'C26 Monitoring has a paragraph headed Drafting the Self');
    assert.deepEqual(para.split('\n').filter((l) => /\bweigh|\bweights?\b|\bscores?\b|blob|strategy quote/i.test(l)), [], 'C26 Drafting the Self holds no line on weights, scores, blobs or strategy quotes');
  });
  // kit-814
  const start = /\n## 1\. Starting up\n([\s\S]*?)\n## /.exec(sup)?.[1] ?? '';
  const asking = /\n## 6\. Questions to the owner\n([\s\S]*?)\n## /.exec(sup)?.[1] ?? '';
  await t.test('K8 Starting up says to draft the Self and then the Exterior after the strategy, high until the owner has the draft', () => {
    const step = start.split('\n').find((l) => /strategy-unwritten/.test(l)) ?? '';
    assert.match(step, /^3\. No strategy, Self or Exterior yet \(`strategy-unwritten`[^)]*`self-missing`[^)]*`exterior-missing`\)[\s\S]*Then the Self, then the Exterior, the same way[\s\S]*`self-missing` and `exterior-missing` are high until the owner has your draft[^.]*`wait` keeps bringing them back[^.]*medium while its question is open[^.]*high again[^.]*\. After their yes, land it \(`merge --chore/, `K8 step 3 opens on all three, and goes on from the strategy to the Self and the Exterior: high until the owner has the draft, so wait brings them back; medium while asked; high again\n${step}`);
  });
  await t.test('K9 Monitoring\'s self-missing line agrees: high until the owner has the draft, medium while asked', () => {
    assert.match(mon, /`self-missing` \([^)]*high until the owner has[^)]*medium while its question is open\)/, 'K9 the self-missing line says its severity');
  });
  await t.test('K10 §6: before a goal-met question recommends Yes, open each thing it names and say what you saw', () => {
    assert.match(asking, /`--class goal-met`[^\n]*Before it recommends Yes, open each thing the question names[^.]*on main or in the running product[^.]*say in `--context` what you saw/, 'K10 the goal-met row says to look first');
  });
});
