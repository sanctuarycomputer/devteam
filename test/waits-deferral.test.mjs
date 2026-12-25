// The deferral gate (kit-575; design every-wait-names-its-cause-and-every-put, "Merge refuses an
// unrecorded deferral", check A16): check-ticket, and so merge, refuses a ticket that puts work off in
// the process's own two phrases with no follow-up observation naming it. "deferred to beta" is read
// in verification.md; "withheld until" there, in the PR body and in the done-whens. A quoted or
// code-span phrase is a mention, a negated one defers nothing, and a heading counts unless its
// section starts None, Nothing or N/A (ruling m-20261209-131155817-supervisor). On a forge's CI the
// follow-up may be in a log not landed yet, so check-pr only warns; merge, on the box, refuses.
// The matcher is lifted out of the source under node:vm; the gate runs through check-ticket and
// check-pr on next-moves-ticket-rows' git fixture (fleetFixture: DEVTEAM_* scrubbed, hub and ports moved).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { addTicket, project, readyGoal } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { kit, review, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts/devteam.mjs'), 'utf8');
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const WORKER = (id) => ({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
const NO_SELFCHECK = ['--no-selfcheck', 'a test fixture: no worker draft to check'];

// the matcher by itself: the top-level function, from its line to the next column-0 "}"
function matcher() {
  const i = SRC.indexOf('\nfunction deferralFails(');
  assert.ok(i >= 0, 'devteam.mjs has function deferralFails');
  const fn = vm.runInContext(`${SRC.slice(i + 1, SRC.indexOf('\n}\n', i) + 2)}\n;deferralFails`, vm.createContext({}));
  // its array, made in this realm, so deepEqual compares lines and not prototypes
  return (...a) => [...fn(...a)];
}
const ID = 'dg-01-a';
const OBSERVE = `observe --kind follow-up --subject ${ID}`;
const ver = (row) => `# Verification\n\n| Done-when | Command | Result |\n|---|---|---|\n| its check passes | node --test | pass |\n\n${row}\n`;

test('waits A16: check-ticket refuses an unrecorded deferral in the two phrases, and passes it once a follow-up names the ticket', async (t) => {
  await t.test('the matcher: each form of a use refuses, a mention or a negation does not', () => {
    const deferralFails = matcher();
    // other deferrals, in words the process doesn't define, are no deferral at all
    const others = {
      'deferred to CI': ver('| the full suite | deferred to CI | CI is the gate |'),
      'deferred to the final review': ver('- The mutation runs: deferred to the final review.'),
      'secrets withheld': ver('| the token | secrets withheld | none in the repo |'),
    };
    for (const [what, verification] of Object.entries(others)) assert.deepEqual(deferralFails(ID, { verification, body: undefined, doneWhen: [] }, false), [], `${what}: no deferral`);
    const refuse = {
      'a table row': ver('| the real phone | not run here | deferred to beta |'),
      'a list item': ver('- The real-phone check: deferred to beta.'),
      'a sentence': ver('The real-phone check is deferred to beta, because no phone reaches this box.'),
      'a heading with content': ver('## Deferred to beta\n\n- the real phone, through the box\'s gateway'),
      'a plain item after the phrase': ver('Deferred to beta: the retry path.'),
      'a negation that is really a list': ver('No phone here; deferred to beta: the real phone.'),
      'any case': ver('THE REAL PHONE IS DEFERRED TO BETA.'),
      '"withheld until" in verification.md': ver('The route is built, withheld until the owner turns it on.'),
      // spec-1's cases: a negation word that only opens a longer clause is no negation
      'a long clause after No': ver('No phone reaches this box so the real-phone check is deferred to beta.'),
      'none after the phrase, opening a reason (kit-661)': ver('- Smoothness of zoom and pan: to be checked by hand. Deferred to beta: nothing on the box can measure it.'),
      'a negation with an exception': ver("Nothing is deferred to beta beyond A18, the finals' own record."),
      'a stray inch mark': ver('The 5" screen check is deferred to beta ("no phone").'),
      'a heading, then a deeper heading with content': ver('## Deferred to beta\n\n### The phone\n\n- the push path'),
      'a quoted heading with content': ver('## "Deferred to beta"\n\n- the push path'),
      'a heading, then None of … and content': ver('## Deferred to beta\n\nNone of the phone paths ran here: the gateway and the push.'),
      'a heading, then No and content': ver('### Deferred to beta\n\n- No real phone here: the push path.'),
      'hyphens': ver('The real-phone check is deferred-to-beta.'),
      'a table label with content': ver('| Deferred to beta | the real phone |'),
      // spec-2's cases: an exception anywhere, a cause between, a phrase-only cell past the first
      'a middle cell with dash notes': ver('| C4 real phone | deferred to beta | - |'),
      'a one-cell row': ver('| deferred to beta |'),
      'none, with an exception': ver('Deferred to beta: none, except the real-phone check.'),
      'an exception before the phrase': ver('Nothing beyond A18 is deferred to beta.'),
      'a cause between the negation and the phrase': ver('No phone here so deferred to beta.'),
      'a cause, then its own subject and verb': ver('No phone so the real-phone check is deferred to beta.'),
      'a cause joined by means': ver('No phone means the real-phone check is deferred to beta.'),
      'a lone dash is no word': ver('No phone here - the check is deferred to beta.'),
      // final-1 and final-1b: the six-word cap, the until phrase hyphenated, but, a second use, markup inside
      'six words then is': ver('No single part of this whole ticket is deferred to beta.'),
      'withheld-until in verification.md': ver('Withheld-until the owner turns it on.'),
      'but after a negation': ver('Nothing is deferred to beta, but CI ran every check.'),
      'a second use after a negated first': ver('Nothing is deferred to beta, and the push path is deferred to beta.'),
      'emphasis inside the phrase': ver('The retry path is deferred to **beta**.'),
      'underscores around the phrase': ver('_deferred to beta_: the push path.'),
      'a soft hyphen': ver('The push path is de\u00adferred to beta.'),
      'an &nbsp;': ver('The push path is deferred&nbsp;to beta.'),
      'a zero-width space': ver('The push path is deferred\u200b to beta.'),
      // kit-1533: one case per other zero-width character plain strips, each inside a word, since \s matches U+FEFF
      'a zero-width non-joiner': ver('The push path is defer\u200cred to beta.'),
      'a zero-width joiner': ver('The push path is defer\u200dred to beta.'),
      'a word joiner': ver('The push path is defer\u2060red to beta.'),
      'a zero-width no-break space': ver('The push path is defer\ufeffred to beta.'),
      'nine words, no connective, ending in is': ver('No phone was on this box today the real-phone check is deferred to beta.'),
      'words between that end in no verb': ver('No phone available deferred to beta.'),
      'a heading, then Nothing with an exception': ver('## Deferred to beta\n\nNothing except push.'),
    };
    for (const [what, verification] of Object.entries(refuse)) {
      const f = deferralFails(ID, { verification, body: undefined, doneWhen: [] }, false);
      assert.equal(f.length, 1, `${what}: refused`);
      assert.match(f[0], /verification\.md line \d+ says "(deferred to beta|withheld until)"/, `${what}: names where`);
      assert.ok(f[0].includes(OBSERVE), `${what}: names the command: ${f[0]}`);
    }
    const body = deferralFails(ID, { verification: ver(''), body: 'Summary.\n\nBuilt, withheld until the owner turns it on.\n', doneWhen: [] }, false);
    assert.match(body[0] ?? '', /the PR body line 3 says "withheld until"/, 'the PR body');
    const dw = deferralFails(ID, { verification: null, body: undefined, doneWhen: ['the route answers', 'built, withheld until the owner turns it on'] }, false);
    assert.match(dw[0] ?? '', /done-when 2 says "withheld until"/, 'a done-when');
    assert.deepEqual(deferralFails(ID, { verification: refuse['a sentence'], body: 'withheld until then', doneWhen: ['withheld until then'] }, true), [], 'a follow-up naming the ticket clears every place');
    const pass = {
      'Nothing is deferred to beta': ver('Nothing is deferred to beta.'),
      'Nothing here is deferred to beta, with a reason': ver('Nothing here is deferred to beta: the ticket changes tests only.'),
      'Deferred to beta: none': ver('Deferred to beta: none.'),
      'a bold label then nothing': ver('- **Deferred to beta:** nothing.'),
      'Deferred to beta: n/a': ver('Deferred to beta: n/a.'),
      'a heading then None': ver('## Deferred to beta\n\nNone. Everything above ran here.'),
      'a heading then Nothing': ver('## Deferred to beta\n\nNothing here.'),
      'a heading then N/A': ver('## Deferred to beta\n\nN/A: every check ran here.'),
      'a heading with an empty section': ver('## Deferred to beta\n\n## Notes\n\nAll ran.'),
      'a double-quoted mention': ver('The gate reads "deferred to beta" in this file.'),
      'a code-span mention': ver('The gate reads `withheld until` in this file.'),
      "a single-quoted mention (this ticket's own done-when)": ver("the PR body or a done-when says 'withheld until', with no follow-up"),
      'not just before it': ver('The real-phone check is not deferred to beta: it ran here.'),
      'there is nothing': ver('There is nothing deferred to beta.'),
      'a negation after a comma': ver('Here, nothing is deferred to beta.'),
      'four words between': ver('Nothing in this ticket is deferred to beta.'),
      'five words between, ending in is': ver('No part of this ticket is deferred to beta.'),
      'none, then a reason in parentheses': ver('Deferred to beta: none (CI covers every check).'),
      'a table label, then none': ver('| Deferred to beta | none |'),
      'a table header': ver('| Check | Deferred to beta? |\n|---|---|\n| push | no |'),
      'a heading then (none)': ver('## Deferred to beta\n\n(none)'),
      'a heading at the end': ver('## Deferred to beta\n'),
      // the connective list is closed, so fail-open (ruling m-20261209-145642028): widening it is a deliberate change
      'a cause joined by an unlisted word (fail-open)': ver('No phone here given it is deferred to beta.'),
      'got as the verb': ver('None of it got deferred to beta.'),
      // kit-1533 spec: only the named &nbsp; is stripped; numeric and other entities split the phrase (fail-open, out of scope)
      'a decimal nbsp entity (fail-open)': ver('The push path is deferred&#160;to beta.'),
      'a hex nbsp entity (fail-open)': ver('The push path is deferred&#xa0;to beta.'),
      'a named soft-hyphen entity (fail-open)': ver('The push path is de&shy;ferred to beta.'),
      'a decimal soft-hyphen entity (fail-open)': ver('The push path is de&#173;ferred to beta.'),
    };
    for (const [what, verification] of Object.entries(pass)) assert.deepEqual(deferralFails(ID, { verification, body: undefined, doneWhen: [] }, false), [], `${what}: no deferral`);
    assert.deepEqual(deferralFails(ID, { verification: ver(''), body: "it says 'withheld until' and `deferred to beta`", doneWhen: ["or whose PR body or a done-when says 'withheld until'"] }, false), [], 'mentions in the body and a done-when');
    assert.deepEqual(deferralFails(ID, { verification: "the owner's check is done; the worker's too", body: undefined, doneWhen: [] }, false), [], 'apostrophes are no quotes');
    assert.equal(deferralFails(ID, { verification: ver("Ann's: deferred to beta, Bo's too."), body: undefined, doneWhen: [] }, false).length, 1, 'a use between two apostrophes is still a use');
  });

  // One ticket on its branch, with every record check-ticket asks for, judged at each head.
  const P = project('deferral');
  const { old, g, ok, run } = P.F;
  readyGoal(P, 'Deferrals recorded', 'dgate');
  addTicket(P, ID, 'dgate');
  addTicket(P, 'dg-02-b', 'dgate');
  const bodyF = path.join(P.F.base, 'body.md');
  write(bodyF, '## One-way doors\n\nNone.\n');
  const trees = {};
  const approved = new Set();
  let pass = 0;
  // the ticket's records, its code and a final review approving that head: returns the head
  const land = (id, verification) => {
    const w = trees[id] ??= (g(['worktree', 'add', '-q', '-b', `ticket/${id}`, path.join(old, '.worktrees', id), 'origin/main'], old), path.join(old, '.worktrees', id));
    const tdir = path.join(w, 'docs/devteam/project/tickets', id);
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- one change\n');
    write(path.join(tdir, 'verification.md'), verification);
    write(path.join(w, id, 'work.txt'), `${++pass}\n`);
    g(['add', '-A'], w); g(['commit', '-qm', `${id}: work ${pass}`], w);
    const h = g(['rev-parse', 'HEAD'], w);
    // the spec and plan approved once, as committed (they never change after)
    if (!approved.has(id)) { approved.add(id); for (const c of ['approve-spec', 'approve-plan']) ok(old, ['act', '--class', c, '--refs', id, ...NO_SELFCHECK, '--', 'ok'], SUP); }
    write(path.join(tdir, `reviews/final-${pass}.md`), review('reviewer-b', h));
    g(['add', '-A'], w); g(['commit', '-qm', `${id}: final-${pass}`], w);
    return g(['rev-parse', 'HEAD'], w);
  };
  const check = (id, head, body = bodyF) => { const r = run(old, ['check-ticket', id, '--sha', head, '--title', `${id}: work`, '--body-file', body]); return { ...r, text: `${r.out}\n${r.err}` }; };
  const deferralLine = (r) => r.text.split('\n').find((l) => l.includes('observe --kind follow-up')) ?? null;

  await t.test('check-ticket: negations and other deferrals pass with no follow-up; a use refuses until one names the ticket', () => {
    const clean = land(ID, ver('| the full suite | deferred to CI | pass |\n| the mutations | deferred to the final review | pass |\n| the token | secrets withheld | none |\n\nNothing is deferred to beta.'));
    const r0 = check(ID, clean);
    assert.equal(r0.status, 0, `the clean ticket passes: ${r0.text}`);
    const head = land(ID, ver('The real-phone check is deferred to beta, because no phone reaches this box.'));
    const r1 = check(ID, head);
    assert.equal(r1.status, 1, `refused: ${r1.text}`);
    assert.match(deferralLine(r1) ?? '', new RegExp(`^fail: verification\\.md line \\d+ says "deferred to beta" with no follow-up naming ${ID}: .*${OBSERVE}`), `the fail line: ${r1.text}`);
    ok(old, ['observe', '--kind', 'follow-up', '--subject', 'dg-02-b', '--detail', 'another ticket\'s put-off'], WORKER('dg-02-b'));
    assert.equal(check(ID, head).status, 1, "a follow-up naming another ticket doesn't count");
    // only a follow-up's own subject counts: not another kind of observation, nor a follow-up that refs it
    ok(old, ['observe', '--kind', 'note', '--subject', ID, '--detail', 'a note on the ticket'], SUP);
    assert.equal(check(ID, head).status, 1, "an observation of another kind naming the ticket doesn't count");
    ok(old, ['observe', '--kind', 'follow-up', '--subject', 'dg-02-b', '--refs', ID, '--detail', 'a put-off that mentions it'], WORKER('dg-02-b'));
    assert.equal(check(ID, head).status, 1, "a follow-up that only refs the ticket doesn't count");
    ok(old, ['observe', '--kind', 'follow-up', '--subject', ID, '--detail', 'the real-phone check, on the beta box'], WORKER(ID));
    const r2 = check(ID, head);
    assert.equal(r2.status, 0, `with the follow-up it passes: ${r2.text}`);
    assert.match(r2.out, new RegExp(`meets the definition of done at ${head.slice(0, 12)}`));
  });

  const withheld = path.join(P.F.base, 'body-withheld.md');
  write(withheld, 'Built, withheld until the owner turns it on.\n\n## One-way doors\n\nNone.\n');

  await t.test('check-ticket: "withheld until" in the PR body refuses the same way', () => {
    addTicket(P, 'dg-05-e', 'dgate');
    const head = land('dg-05-e', ver('Nothing is deferred to beta.'));
    const r0 = check('dg-05-e', head);
    assert.equal(r0.status, 0, `with a plain body it passes: ${r0.text}`);
    const r1 = check('dg-05-e', head, withheld);
    assert.equal(r1.status, 1, `the PR body refuses: ${r1.text}`);
    assert.match(deferralLine(r1) ?? '', /^fail: the PR body line 1 says "withheld until" with no follow-up naming dg-05-e: /, r1.text);
    // ID's follow-up, from the step before, covers its PR body too
    assert.equal(check(ID, g(['rev-parse', 'HEAD'], trees[ID]), withheld).status, 0, "ID's follow-up covers its PR body too");
  });

  await t.test('check-ticket: "withheld until" in a done-when refuses the same way', () => {
    addTicket(P, 'dg-03-c', 'dgate', { done_when: ['built, withheld until the owner turns it on'] });
    const h3 = land('dg-03-c', ver('Nothing is deferred to beta.'));
    const r3 = check('dg-03-c', h3);
    assert.equal(r3.status, 1, `a done-when refuses: ${r3.text}`);
    assert.match(deferralLine(r3) ?? '', /done-when 1 says "withheld until" with no follow-up naming dg-03-c/, r3.text);
    const r4 = check('dg-03-c', h3, withheld);
    assert.match(deferralLine(r4) ?? '', /done-when 1 says "withheld until"; the PR body line 1 says "withheld until"/, `both places in one line: ${r4.text}`);
    ok(old, ['observe', '--kind', 'follow-up', '--subject', 'dg-03-c', '--detail', 'turned on by the owner later'], WORKER('dg-03-c'));
    assert.equal(check('dg-03-c', h3, withheld).status, 0, 'with the follow-up it passes');
  });

  await t.test("check-pr on a forge's CI warns, since the follow-up may be in a log not landed yet", () => {
    addTicket(P, 'dg-04-d', 'dgate');
    const h = land('dg-04-d', ver('The real-phone check is deferred to beta.'));
    const r = run(trees['dg-04-d'], ['check-pr', '--head-ref', 'ticket/dg-04-d', '--sha', h, '--title', 'dg-04-d: work', '--body-file', bodyF]);
    const text = `${r.out}\n${r.err}`;
    assert.ok(!text.split('\n').some((l) => l.startsWith('fail:') && l.includes('observe --kind follow-up')), `no fail line for it: ${text}`);
    assert.match(r.err, /warning: verification\.md line \d+ says "deferred to beta" with no follow-up naming dg-04-d: .*merge checks it/, `a warning: ${text}`);
  });

  await t.test("finals mode skips the rule: approved finals still put the ticket in the merge line, and merge's own check refuses it", () => {
    addTicket(P, 'dg-06-f', 'dgate');
    const h = land('dg-06-f', ver('The real-phone check is deferred to beta.'));
    assert.equal(check('dg-06-f', h).status, 1, 'check-ticket refuses it');
    ok(old, ['phase', 'awaiting-word'], WORKER('dg-06-f'));
    const m = JSON.parse(ok(old, ['moves', '--json'], SUP)).moves.find((x) => x.subject === 'ticket:dg-06-f');
    assert.ok(['merge-it', 'merge-line'].includes(m?.move), `its finals hold, so it waits to merge: ${JSON.stringify(m)}`);
  });
});
