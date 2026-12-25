// kit-131, end to end: a project draws project/self.md, then project/exterior.md, each landed only
// with the owner's answer of its own class, and both go stale as the strategy moves (OUT-S5); the
// supervisor's senses, described in markdown (project/senses.md and readings under project/senses/),
// change nothing the kit decides (OUT-S2). One fixture project, Tillstack (a checkout for independent
// shops that depends on Stripe, with Cartwell its alternative), walked through the way a supervisor
// would: chore start, the draft, self check or exterior check, chore pr, ask, the owner's answer,
// merge --chore. Each step is a subtest of the one walk, named for its check (E1…) in the spec's
// acceptance table, so one red step leaves the next to run.
// kit-1209: split from test/outside-senses-e2e.test.mjs (E1-E5)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, write } from './lib/kit.mjs';
import { fixture, SUP } from './lib/next-step-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const P = 'docs/devteam/project';
const STRAT = `${P}/strategy.md`;
const SELF = `${P}/self.md`;
const EXT = `${P}/exterior.md`;
const FIX = (f) => cliRead(fs.readFileSync, fs, new URL(`./fixtures/outside-e2e/${f}`, import.meta.url), 'utf8');
const STRATEGY = FIX('strategy.md');
const SELF_MD = FIX('self.md');
const EXTERIOR_MD = FIX('exterior.md');
// the code self.md's parts name, and Stripe as a dependency
const CODE = { 'src/checkout/page.js': 'export {};\n', 'src/payments/charge.js': 'export {};\n', 'package.json': `${JSON.stringify({ name: 'tillstack', dependencies: { stripe: '^17.0.0' } }, null, 2)}\n` };
const re = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// The project: main holds the strategy (linking self.md) and the code, and no self.md, unless start
// says otherwise; a gh on PATH says acme/tillstack is private (or vis), as the supervisor would have found it.
function project({ name = 'outside-e2e', vis = 'PRIVATE', start = {} } = {}) {
  const F = fixture(name);
  const { old, g } = F;
  const bin = path.join(F.base, 'bin');
  g(['config', `url.${F.org}.insteadOf`, 'https://github.com/acme/tillstack.git'], old);
  g(['remote', 'set-url', 'origin', 'https://github.com/acme/tillstack.git'], old);
  write(path.join(bin, 'gh'), `#!/bin/sh\ncase "$*" in *acme/tillstack*) ;; *) exit 1 ;; esac\nif [ "$1 $2" = "repo view" ]; then echo ${vis}; exit 0; fi\nexit 1\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const ENV = { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const run = (args, env = ENV) => { const r = F.run(old, args, env); return { status: r.status, out: r.out, err: r.err, text: `${r.out}\n${r.err}` }; };
  // a command run in another checkout, such as a chore's worktree (self check and exterior check read the working tree)
  const runIn = (cwd, args) => { const r = F.run(cwd, args, ENV); return { status: r.status, out: r.out, err: r.err, text: `${r.out}\n${r.err}` }; };
  const ok = (args, env) => { const r = run(args, env); assert.equal(r.status, 0, `${args.join(' ')}\n${r.text}`); return r.out; };
  // the owner's own command: no role
  const owner = (args) => ok(args, { PATH: ENV.PATH });
  const onMain = (changes, msg) => {
    for (const [rel, text] of Object.entries(changes)) {
      if (text === null) fs.rmSync(path.join(old, rel), { recursive: true, force: true });
      else write(path.join(old, rel), text);
    }
    g(['add', '-A'], old);
    g(['commit', '-qm', msg], old);
    g(['push', '-q', 'origin', 'main'], old);
  };
  onMain({ [STRAT]: STRATEGY, ...CODE, ...start }, 'tillstack');
  const blob = (rel) => g(['rev-parse', `origin/main:${rel}`], old);
  // a chore as the supervisor makes one: start it, change its worktree, chore pr; its head
  const chore = (slug, change) => {
    const w = path.join(old, '.worktrees', `chore-${slug}`);
    if (!fs.existsSync(w)) ok(['chore', 'start', slug]);
    change(w);
    ok(['chore', 'pr', slug, '--title', `${slug} draft`]);
    return g(['rev-parse', 'HEAD'], w);
  };
  // chore pr as it goes, refused or not (--names-checked words in more); and whether the branch is pushed
  const chorePr = (slug, change, more = []) => {
    const w = path.join(old, '.worktrees', `chore-${slug}`);
    if (!fs.existsSync(w)) ok(['chore', 'start', slug]);
    change(w);
    return run(['chore', 'pr', slug, '--title', `${slug} draft`, ...more]);
  };
  const pushed = (slug) => Boolean(g(['ls-remote', 'origin', `refs/heads/chore-${slug}`], old));
  const merge = (slug, q, dry = true) => run(['merge', '--chore', slug, ...(dry ? ['--dry-run'] : []), ...(q ? ['--approved', q] : [])]);
  const body = path.join(F.base, 'pr-body.md');
  write(body, 'x\n\n## One-way doors\n\nNone.\n');
  const checkPr = (slug, sha, q) => run(['check-pr', '--head-ref', `chore-${slug}`, '--sha', sha, '--title', `chore-${slug}: x`, '--body-file', body, ...(q ? ['--approved', q] : [])]);
  // ask the owner about the draft of rel on chore-<slug>, as supervisor.md says; the question's id
  // (a strategy-change names no chore: it lands in any PR its pinned text is the head of)
  let n = 0, O = null;
  const ask = (cls, rel, title, slug) => ok(['ask', '--question', `Approve this draft of ${title} (${++n})?`, '--recommendation', 'yes', '--stake', '3', '--urgency', '2',
    '--from', (O ??= ok(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test asks came from']).split('\n')[0].trim()), '--class', cls, '--reasons', 'owner-only', '--links', JSON.stringify([{ title, path: rel, ref: `chore-${slug}` }]), ...(cls === 'strategy-change' ? [] : ['--approves', `chore-${slug}`])]).trim();
  const answered = (cls, rel, title, slug) => { const q = ask(cls, rel, title, slug); owner(['answer', q, 'yes']); return q; };
  const metrics = () => json(ok(['metrics', '--json']));
  const findings = (kind) => metrics().findings.filter((f) => f.kind === kind);
  return { ...F, ENV, run, runIn, ok, owner, onMain, blob, chore, chorePr, pushed, merge, checkPr, ask, answered, metrics, findings };
}

// a draft check run in the chore's worktree: it read the draft (not "not drafted" or "nothing to check") and found no error
const checked = (r, m) => { assert.equal(r.status, 0, `${m}: exits 0\n${r.text}`); assert.doesNotMatch(r.text, /not drafted|nothing to check|error/, m); };
// a refusal: a non-zero exit and its own words
const refused = (r, pattern, m) => { assert.notEqual(r.status, 0, `${m}: exits non-zero\n${r.text}`); assert.match(r.text, pattern, m); };
const landed = (r, m) => assert.equal(r.status, 0, `${m}\n${r.text}`);


test('Tillstack draws self.md, then exterior.md, each landed only with the owner\'s answer; both go stale; its senses change nothing: E1-E5', async (t) => {
  const W = project();
  const check = (title, fn) => t.test(title, fn);
  try {
    await check('E1 a written strategy and no self.md: self-missing, and no exterior-missing', () => {
      const f = W.findings('self-missing');
      assert.equal(f.length, 1, `E1 one self-missing\n${JSON.stringify(f)}`);
      assert.equal(f[0].key, W.blob(STRAT), 'E1 keyed by the strategy\'s blob');
      assert.equal(f[0].severity, 'high', 'K1 self-missing is high until the owner is asked about a draft');
      assert.deepEqual(W.findings('exterior-missing'), [], 'E1 no exterior-missing without self.md');
    });

    // kit-814: what the owner has been asked sets self-missing's and exterior-missing's severity
    const severity = (kind) => W.findings(kind).map((f) => f.severity);
    let q0 = null;
    await check('K2 self-missing is medium while a self-change question is open', () => {
      W.chore('self-0', (w) => write(path.join(w, SELF), SELF_MD));
      q0 = W.ask('self-change', SELF, 'The Self', 'self-0');
      assert.deepEqual(severity('self-missing'), ['medium'], 'K2 medium while the owner reads the draft');
    });
    await check('K2b self-missing is high again after the owner refines it', () => {
      W.owner(['answer', q0, 'No: say what it makes first']);
      assert.deepEqual(severity('self-missing'), ['high'], 'K2b high again once the owner refines it');
    });

    let selfQ = null;
    await check('E2 self.md drawn from the code and the strategy: refused until the owner\'s self-change answer pins it, then lands', () => {
      const sha = W.chore('self', (w) => { write(path.join(w, SELF), SELF_MD); checked(W.runIn(w, ['self', 'check']), 'E2 the draft passes self check'); });
      refused(W.merge('self'), new RegExp(`changes ${re(SELF)}: .*the owner's answer is needed: ask --class self-change`), 'E2 no answer: merge refuses');
      assert.match(W.checkPr('self', sha).text, new RegExp(`warn: changes ${re(SELF)}: .*ask --class self-change`), 'E2 no answer: check-pr warns');
      selfQ = W.answered('self-change', SELF, 'The Self', 'self');
      // the answer pins the text asked about: a draft changed after it is refused, the same text back lands
      W.chore('self', (w) => write(path.join(w, SELF), `${SELF_MD}\nA line the owner never saw.\n`));
      refused(W.merge('self', selfQ), new RegExp(`${re(SELF)} at the head is not the text ${selfQ} asked the owner about`), 'E2 a draft changed after the answer is refused under it');
      const back = W.chore('self', (w) => write(path.join(w, SELF), SELF_MD));
      assert.notEqual(back, sha, 'E2 the text back is a new commit, not the one the answer was asked at');
      landed(W.checkPr('self', back, selfQ), 'E2 check-pr passes under the answer');
      landed(W.merge('self', selfQ, false), 'E2 merge --chore lands it under the answer');
      W.g(['pull', '-q', '--ff-only', 'origin', 'main'], W.old);
      assert.equal(W.g(['show', `origin/main:${SELF}`], W.old), SELF_MD.trimEnd(), 'E2 main holds the approved self.md');
      assert.deepEqual(W.findings('self-missing'), [], 'E2 self-missing gone');
    });

    await check('K3a exterior-missing is high until the owner is asked about a draft', () => {
      assert.deepEqual(severity('exterior-missing'), ['high'], 'K3a high until the owner is asked about a draft');
    });
    let q1 = null;
    await check('K3 exterior-missing is medium while an exterior-change question is open', () => {
      W.chore('exterior-0', (w) => write(path.join(w, EXT), EXTERIOR_MD));
      q1 = W.ask('exterior-change', EXT, 'The exterior', 'exterior-0');
      assert.deepEqual(severity('exterior-missing'), ['medium'], 'K3 medium while the owner reads the draft');
    });
    await check('K3b exterior-missing is high again after the owner refines it', () => {
      W.owner(['answer', q1, 'No: name the shops first']);
      assert.deepEqual(severity('exterior-missing'), ['high'], 'K3b high again once the owner refines it');
    });

    let extQ = null;
    await check('E3 exterior.md drawn from both: exterior-missing until then; refused until an exterior-change answer pins it, then lands', () => {
      assert.equal(W.findings('exterior-missing').length, 1, 'E3 exterior-missing once main has self.md and a linking strategy');
      const sha = W.chore('exterior', (w) => { write(path.join(w, EXT), EXTERIOR_MD); checked(W.runIn(w, ['exterior', 'check']), 'E3 the draft passes exterior check'); });
      refused(W.merge('exterior'), new RegExp(`changes ${re(EXT)}: .*the owner's answer is needed: ask --class exterior-change`), 'E3 no answer: merge refuses');
      assert.match(W.checkPr('exterior', sha).text, new RegExp(`warn: changes ${re(EXT)}: .*ask --class exterior-change`), 'E3 no answer: check-pr warns');
      refused(W.merge('exterior', selfQ), new RegExp(`changing ${re(EXT)} needs an answered exterior-change question`), 'E3 the self-change answer does not land exterior.md');
      extQ = W.answered('exterior-change', EXT, 'The exterior', 'exterior');
      landed(W.checkPr('exterior', sha, extQ), 'E3 check-pr passes under the answer');
      landed(W.merge('exterior', extQ, false), 'E3 merge --chore lands it under the answer');
      W.g(['pull', '-q', '--ff-only', 'origin', 'main'], W.old);
      assert.equal(W.g(['show', `origin/main:${EXT}`], W.old), EXTERIOR_MD.trimEnd(), 'E3 main holds the approved exterior.md');
      assert.deepEqual(W.findings('exterior-missing'), [], 'E3 exterior-missing gone');
      assert.deepEqual(W.findings('exterior-stale'), [], 'E3 not stale: drawn from main\'s strategy.md and self.md');
    });

    await check('E4 one PR changing both under one --approved is refused, whichever answer it cites', () => {
      // a new self.md and a new exterior.md in one chore
      const sha = W.chore('both', (w) => {
        write(path.join(w, SELF), `${SELF_MD}\nIt also prints receipts.\n`);
        write(path.join(w, EXT), `${EXTERIOR_MD}\nShops print their receipts.\n`);
      });
      const bySelf = W.answered('self-change', SELF, 'The Self', 'both');
      refused(W.merge('both', bySelf), new RegExp(`is a self-change question; changing ${re(EXT)} needs an answered exterior-change question`), 'E4 under the self-change answer, merge');
      refused(W.checkPr('both', sha, bySelf), new RegExp(`changing ${re(EXT)} needs an answered exterior-change question`), 'E4 under the self-change answer, check-pr');
      const byExt = W.answered('exterior-change', EXT, 'The exterior', 'both');
      refused(W.merge('both', byExt), new RegExp(`is an? exterior-change question; changing ${re(SELF)} needs an answered self-change question`), 'E4 under the exterior-change answer, merge');
      refused(W.checkPr('both', sha, byExt), new RegExp(`changing ${re(SELF)} needs an answered self-change question`), 'E4 under the exterior-change answer, check-pr');
    });

    await check('E5 both on main: self show and exterior show print them; dashboard-data carries neither', () => {
      const self = W.ok(['self', 'show']);
      assert.ok(self.includes(SELF_MD.trim()), `E5 self show prints the Self, a plain document (kit-862)\n${self}`);
      assert.equal(W.ok(['exterior', 'show']), `Exterior: ${EXT} on main\n\n${EXTERIOR_MD.trimEnd()}`, 'E5 exterior show prints the exterior, a plain document (kit-863)');
      const d = json(W.ok(['dashboard-data']));
      assert.ok(!Object.hasOwn(d, 'self'), 'E5 dashboard-data carries no self key: the page reads the document (kit-868)');
      assert.ok(!Object.hasOwn(d, 'exterior'), 'E5 dashboard-data carries no exterior key: the page reads the document (kit-868)');
    });
  } finally { W.done(); }
});
