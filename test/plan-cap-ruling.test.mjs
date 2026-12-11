import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { sessionOf, threadsFixture, write } from './lib/kit.mjs';

// quality.md §3, Passes: a design or graph review still at CHANGES after pass 3 goes to the
// supervisor. Its approve-feature-plan ruling lands the plan (merge --plan --ruling) only on a
// CHANGES at pass 3 or later with no Critical, naming every Important finding, at a commit that
// holds at the head; a landed plan stays valid on main by the act that merged it.
test('merge --plan --ruling: the supervisor\'s ruling after pass 3 stands in for an APPROVE, and only then', () => {
  const F = threadsFixture('capruling');
  try {
    const { goal } = F.approval();
    F.owner(['goal', 'decide', goal, 'approve']);
    const PL = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'cards' };
    const wt = path.join(F.base, 'plan-cards');
    F.g(['worktree', 'add', '-q', '-b', 'plan/cards', wt, 'origin/main'], F.old);
    const commit = (msg) => { F.g(['add', '-A'], wt); F.g(['commit', '-qm', msg], wt); return F.g(['rev-parse', 'HEAD'], wt); };
    // a review record; decl: its "- Critical:" and "- Owner's alone:" lines (null leaves one out)
    const rec = (sha, verdict, rows, decl = ['none', 'none']) => `- Reviewer: reviewer-b\n${decl[0] === null ? '' : `- Critical: ${decl[0]}\n`}${decl[1] === null ? '' : `- Owner's alone: ${decl[1]}\n`}\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${rows.map(([id, sev, rule = 'planning.md D4', text = 'defect: a gap']) => `| ${id} | ${sev} | ${rule} | tickets | ${text} | |`).join('\n')}\n\nVerdict: ${verdict} ${sha}\n`;
    const reviews = (n, sha, graphRows, designRows, gdecl, ddecl) => {
      write(path.join(wt, `docs/devteam/project/reviews/cards/graph-${n}.md`), rec(sha, 'CHANGES', graphRows, gdecl));
      write(path.join(wt, `docs/devteam/project/reviews/self-serve-billing/design-${n}.md`), rec(sha, 'CHANGES', designRows, ddecl));
    };
    const gate = (ruling) => {
      F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
      const r = F.run(F.old, ['check-pr', '--head-ref', 'plan/cards', '--sha', F.g(['rev-parse', 'HEAD'], wt), '--title', 'plan-cards: cards', ...(ruling ? ['--ruling', ruling] : [])], F.SUP);
      return { status: r.status, said: `${r.out}\n${r.err}` };
    };
    const refused = (g, re, when) => { assert.notEqual(g.status, 0, `${when}: ${g.said}`); assert.match(g.said, re, when); };
    // a commit time is in whole seconds: a ruling made a second after the records it saw
    const tick = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
    const decide = (what, cls = 'approve-feature-plan') => tick() && F.sup(['decide', '--class', cls, '--scope', 'plan-cards', '--', what]).split('\n')[0].trim();

    write(path.join(wt, 'docs/devteam/project/designs/self-serve-billing.md'), '# Design: billing\n\n## TL;DR\n\n- cards first\n\n## Goals\n\nadmins pay alone\n');
    F.ok(wt, ['feature', 'add', 'cards', '--json', JSON.stringify({ title: 'Cards', goals: [goal], preconditions: [`${goal}#1`], design: 'project/designs/self-serve-billing.md', stories: [{ id: 'CARD-S1', text: 'admin adds a card', release: 'v0.2.0' }] })], PL);
    F.ok(wt, ['ticket', 'add', 'card-01-capture', '--json', JSON.stringify({ title: 'card capture', feature: 'cards', component: 'card', kind: 'build', size: 'S', risk: 'normal', serves: ['CARD-S1'], depends_on: [], touches: ['cards/**'], done_when: ['card test passes in CI'] })], PL);
    const planned = commit('plan cards');
    const at = planned.slice(0, 12);

    // a first review saved as pass 3 is no pass 3: its track's passes 1 and 2 are missing
    reviews(3, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    commit('a lone pass 3');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1 and DC1 fixed at ${at}`)), /graph-3\.md is no pass 3: graph passes 1, 2 of its track have no record/, 'a lone pass 3');
    assert.doesNotMatch(gate(null).said, /after pass 3 the supervisor may rule/, 'no hint on a lone pass 3, which a ruling can\'t stand in for');
    F.g(['reset', '-q', '--hard', planned], wt);
    // nor do empty files make passes 1 and 2: an earlier pass is a review, with a verdict and a reviewer
    for (const n of [1, 2]) for (const f of [`cards/graph-${n}.md`, `self-serve-billing/design-${n}.md`]) write(path.join(wt, `docs/devteam/project/reviews/${f}`), '');
    reviews(3, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    commit('empty passes 1 and 2');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1 and DC1 fixed at ${at}`)), /graph-3\.md is no pass 3: graph-1\.md has no Verdict line the kit reads[^]*the way on: write that line as quality\.md §3 has it/, 'empty earlier passes');
    F.g(['reset', '-q', '--hard', planned], wt);

    // pass 2 at CHANGES: the cap is not reached, so no ruling stands in
    reviews(1, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(2, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    commit('reviews 1-2');
    assert.doesNotMatch(gate(null).said, /after pass 3 the supervisor may rule/, 'no hint before pass 3');
    refused(gate(decide(`cards: GC1 and DC1 fixed at ${at}`)), /the latest graph review is not APPROVE; d-\S+ can't stand in for graph-2\.md: a ruling counts only on a CHANGES at pass 3 or later/, 'a ruling at pass 2');

    // pass 3 at CHANGES with Important findings only
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Important'], ['GC3', 'Important'], ['GC4', 'Minor']], [['DC1', 'Important']]);
    commit('reviews 3');
    // the planner fixes what pass 3 found: the reviews' own commit no longer holds, the ruling's does
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"GC1-GC3, DC1 fixed"}'], PL);
    const fixed = commit('revision 4');
    const capped = fixed;
    const at4 = fixed.slice(0, 12);
    // a forge's bare check-pr: where only a ruling is wanting it warns and passes (merge is the wall, below)
    const bare = gate(null);
    assert.equal(bare.status, 0, `a bare check at the cap passes: ${bare.said}`);
    assert.match(bare.said, /warn: feature cards: the latest graph review is not APPROVE \(after pass 3 the supervisor may rule: merge --plan cards --ruling <d-id>, quality\.md §3\); merge --plan needs the supervisor's --ruling/, 'no ruling, at the cap');
    assert.match(bare.said, /warn: feature cards: the latest design review is not APPROVE \(after pass 3 the supervisor may rule/, 'and on the design line');
    // validate --strict itself, as merge runs it, still refuses
    const strict = F.run(wt, ['validate', '--strict', '--plan', 'cards'], F.SUP);
    assert.notEqual(strict.status, 0, strict.out);
    assert.match(strict.out, /error: feature cards: the latest graph review is not APPROVE \(after pass 3/, strict.out);
    // DE-4: a planner's message in the hint case: the supervisor's answer is its ruling
    const capMsg = F.ok(wt, ['send', 'supervisor', 'cards: pass 3 says CHANGES, both lines none', '--kind', 'blocked'], PL).split('\n')[0].trim();
    const capMove = JSON.parse(F.sup(['moves', '--json'])).moves.find((m) => m.subject === 'planner:cards');
    assert.equal(capMove?.command, `decide --class approve-feature-plan --scope plan-cards -- "…", then merge --plan cards --ruling <d-id>, then send plan-cards "…" --kind ruling --re ${capMsg}`, JSON.stringify(capMove));
    assert.match(capMove.words, /past pass 3, a ruling can land the plan/);
    F.sup(['send', 'plan-cards', 'ruling at the cap', '--kind', 'ruling', '--re', capMsg]);
    // a ruling naming every Important finding (GC1-GC3 a run), at a commit that holds at the head
    const ruling = decide(`cards at the pass-3 cap: graph-3.md GC1-GC3 and design-3.md DC1 fixed at ${at4}; no fourth pass`);
    const ok = gate(ruling);
    assert.equal(ok.status, 0, `the ruling at the cap: ${ok.said}`);
    assert.doesNotMatch(ok.said, /not APPROVE/);
    refused(gate(decide(`cards: graph-3.md: GC1-GC3 and DC1 fixed at ${at4}`)), /d-\S+ doesn't name design-3\.md, the record it would rule on/, 'a ruling that names no design record');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1, GC3 and DC1 fixed at ${at4}`)), /d-\S+ doesn't name graph-3\.md's GC2/, 'a ruling that skips a finding');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1-GC3 and DC1 fixed at ${at4}`, 'replan-within-feature')), /d-\S+ is not the supervisor's approve-feature-plan decision/, 'a ruling of another class');
    refused(gate(F.sup(['decide', '--class', 'approve-feature-plan', '--scope', 'plan-billing', '--', `graph-3.md, design-3.md: GC1-GC3 and DC1 fixed at ${at4}`]).split('\n')[0].trim()), /d-\S+ is not a ruling on plan-cards alone/, 'a ruling on another plan');
    // one ruling for two plans lands neither
    refused(gate(tick() && F.sup(['decide', '--class', 'approve-feature-plan', '--scope', 'plan-cards', '--refs', 'plan-billing', '--', `graph-3.md, design-3.md: GC1-GC3 and DC1 fixed at ${at4}`]).split('\n')[0].trim()), /d-\S+ is not a ruling on plan-cards alone/, 'a ruling on two plans');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1-GC3 and DC1 fixed at ${at}`)), /d-\S+ names no commit that holds at the head/, 'a ruling at the commit before the fixes');
    refused(gate(decide('cards: graph-3.md, design-3.md: GC1-GC3 and DC1 fixed')), /d-\S+ names no commit that holds at the head/, 'a ruling that names no commit');
    // a Disposition filled in after the ruling (quality.md allows it) leaves the record the ruling saw
    tick();
    const gw3 = path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md');
    write(gw3, fs.readFileSync(gw3, 'utf8').replace('| defect: a gap | |', '| defect: a gap | fixed |'));
    commit('dispose GC1 after the ruling');
    const disposed = gate(ruling);
    assert.equal(disposed.status, 0, `a disposition filled in after the ruling: ${disposed.said}`);
    F.g(['reset', '-q', '--hard', capped], wt);

    // records written after the ruling are outside it, even reusing its ids: a pass 4 ...
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-4.md'), rec(fixed, 'CHANGES', [['GC1', 'Important']]));
    commit('a pass 4 after the ruling');
    refused(gate(ruling), /d-\S+ doesn't name graph-4\.md, the record it would rule on/, 'a pass 4 after the ruling');
    F.g(['reset', '-q', '--hard', capped], wt);
    // ... and a pass 3 rewritten after it
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Important'], ['GC3', 'Important']], [['DC1', 'Important']]);
    commit('pass 3 rewritten after the ruling');
    refused(gate(ruling), /d-\S+ names no commit that holds at the head/, 'a pass 3 rewritten after the ruling');
    F.g(['reset', '-q', '--hard', capped], wt);
    // ... and a pass written after the commit a ruling names, though only records were added since
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-4.md'), rec(fixed, 'CHANGES', [['GC1', 'Important']]));
    write(path.join(wt, 'docs/devteam/project/reviews/self-serve-billing/design-4.md'), rec(fixed, 'CHANGES', [['DC1', 'Important']]));
    commit('passes 4 after the fixes');
    refused(gate(decide(`cards: graph-4.md, design-4.md: GC1 and DC1 fixed at ${at4}`)), /graph-4\.md is not in the commit d-\S+ names: a ruling covers only the records it saw/, 'a pass written after the named commit');
    F.g(['reset', '-q', '--hard', capped], wt);

    // a Critical row stops the plan whatever the lines say: a Critical goes to the supervisor as
    // blocked (quality.md §3, Passes), never to the owner, and no hint offers a ruling
    reviews(3, planned, [['GC1', 'Important'], ['GC2', '**Critical**']], [['DC1', 'Important']]);
    const critAt = commit('a Critical at pass 3').slice(0, 12);
    const crit = gate(ruling).said;
    assert.match(crit, /graph-3\.md has a Critical row \(GC2\); a Critical goes to the supervisor as blocked \(quality\.md §3\), never to a ruling: the way on is to have it fixed, then another pass/, crit);
    assert.doesNotMatch(crit, /devteam\.mjs ask/, 'no ask for a Critical');
    // a ruling the design record alone would take (it names the commit that has both records):
    // validate fails on the graph
    const half = gate(decide(`cards: graph-3.md GC1, GC2 and design-3.md DC1 fixed at ${critAt}`));
    refused(half, /graph-3\.md has a Critical row \(GC2\)/, 'a ruling refused on one stage');
    assert.doesNotMatch(gate(null).said, /graph review is not APPROVE \(after pass 3 the supervisor may rule/, 'no hint past a Critical');
    F.g(['reset', '-q', '--hard', capped], wt);
    // a row or a severity the kit can't read; a record with no findings table
    const unread = [
      [[['GC1', 'Important'], ['F-1', 'Important']], /graph-3\.md has a findings row the kit can't read \("F-1"/, 'an id F-1'],
      [[['GC1', 'Important'], ['1', 'Important']], /graph-3\.md has a findings row the kit can't read \("1"/, 'an id 1'],
      [[['GC1', 'Important'], ['GC2: Important, see planning.md D4', '']], /graph-3\.md has a findings row the kit can't read/, 'an unparseable row'],
      [[['GC1', 'Important'], ['GC2', 'High']], /graph-3\.md's row GC2 "High" has a severity that is none of Critical, Important, Minor or Suggestion/, 'a severity the kit can\'t classify'],
      [[['GC1', 'Important'], ['GC2', 'Major']], /graph-3\.md's row GC2 "Major" has a severity that is none of Critical, Important, Minor or Suggestion: the kit can't tell whether it means Critical/, 'Major'],
    ];
    const another = /; the way on: another pass whose record follows quality\.md §3 \(four severities, the two lines\); a ruling can then land/;
    for (const [rows, re, when] of unread) {
      reviews(3, planned, rows, [['DC1', 'Important']]);
      commit(when);
      refused(gate(ruling), re, when);
      assert.match(gate(ruling).said, another, `another pass: ${when}`);
      assert.doesNotMatch(gate(null).said, /after pass 3 the supervisor may rule/, `no hint: ${when}`);
      F.g(['reset', '-q', '--hard', capped], wt);
    }
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md'), `- Reviewer: reviewer-b\n- Critical: none\n- Owner's alone: none\n\n| Id | Severity | Rule | Where | Finding |\n|---|---|---|---|---|\n| GC1 | Important | planning.md D4 | tickets | defect: a gap |\n\nVerdict: CHANGES ${planned}\n`);
    commit('a table with no Disposition column');
    refused(gate(ruling), /graph-3\.md has no findings table the kit can read \(a header row with a Disposition column\); the way on: another pass/, 'a table with no Disposition column');
    F.g(['reset', '-q', '--hard', capped], wt);
    // the two lines, read as a person reads them (quality.md §3): the record normalised first (line
    // ends, entities, format characters, look-alikes, escapes), then only the one top-level
    // "- Owner's alone:" line can reach the owner; a Critical anywhere is the supervisor's, blocked;
    // anything else the scan finds is a slip, another pass
    const rows3 = [['GC1', 'Important'], ['GC2', 'Important'], ['GC3', 'Important']];
    const g3w = path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md');
    const LINES = "- Critical: none\n- Owner's alone: none\n";
    const OWNER = /The way on: ask the owner, devteam\.mjs ask --question "plan-cards: project\/reviews\/cards\/graph-3\.md declares a matter only the owner settles/;
    const BLOCKED = /; a Critical goes to the supervisor as blocked \(quality\.md §3\), never to a ruling: the way on is to have it fixed, then another pass/;
    const SLIP = /; the way on: another pass whose record follows quality\.md §3/;
    const SCAN = /graph-3\.md has an owner's matter or a declaration label outside its line \(line \d+\): if it's an open matter only the owner settles, put its id on the Owner's alone line; otherwise reword it/;
    // the word critical outside the two lines: a slip, never blocked (blunt: a fixed Critical costs a rewording pass)
    const CRITW = /graph-3\.md calls something Critical \(line \d+\): if it's an open Critical, mark it in the table, otherwise reword/;
    // a value that isn't exactly a negative and doesn't reach the owner or blocked
    const MARKUP = (what) => new RegExp(`graph-3\\.md has ${what}: markup the kit can't read as shown; write plain text`);
    const EXACT = (line) => new RegExp(`graph-3\\.md says ${JSON.stringify(line).replace(/[.()]/g, '\\$&')}: write exactly \`none\`, or name the open matter's id`);
    // each case: what the graph-3 record's two lines become (or the record, by a function), what it says, and its route
    const lines = [
      [() => "- Owner's alone: none\n", /graph-3\.md has no "- Critical: none" line at the top level/, SLIP, 'no Critical line'],
      [() => '- Critical: none\n', /graph-3\.md has no "- Owner's alone: none" line/, SLIP, 'no Owner\'s alone line'],
      [() => "- Critical: \n- Owner's alone: none\n", EXACT('- Critical: '), SLIP, 'an empty line'],
      [() => `${LINES}- Critical: none\n`, /graph-3\.md has 2 "- Critical:" lines/, SLIP, 'a second Critical line'],
      [() => "- Critical: none\n- Owner's alone: none, but ask about pricing\n", EXACT("- Owner's alone: none, but ask about pricing"), SLIP, 'a negative with more on it'],
      // exact negatives (CZ-2): anything after a negative is a slip, never the owner
      [() => "- Critical: none\n- Owner's alone: none (D4's door answered in q-20261201-000000000)\n", EXACT("- Owner's alone: none (D4's door answered in q-20261201-000000000)"), SLIP, 'a negative with an answered door after it'],
      [() => "- Critical: none (G2 fixed)\n- Owner's alone: none\n", EXACT('- Critical: none (G2 fixed)'), SLIP, 'a Critical negative with a fix after it'],
      [() => "- Critical: none\n- Owner's alone: none!\n", EXACT("- Owner's alone: none!"), SLIP, 'none!'],
      [() => "- Critical: nil\n- Owner's alone: none\n", EXACT('- Critical: nil'), SLIP, 'nil'],
      [() => `${LINES}- Owner's alone: GC2\n`, /graph-3\.md has 2 "- Owner's alone:" lines/, SLIP, 'two Owner\'s alone lines, one naming GC2'],
      // the owner: the one line, naming an id or saying something
      [() => "- Critical: none\n- Owner's alone: GC2, GC3\n", /graph-3\.md declares a matter only the owner settles \("- Owner's alone: GC2, GC3"\)/, new RegExp(`${OWNER.source} \\(GC2, GC3\\)\\.`), 'an owner\'s matter named by id'],
      [() => "- Critical: none\n- Owner's alone: q-20261201-000000000-supervisor\n", /declares a matter only the owner settles \("- Owner's alone: q-20261201-000000000-supervisor"\)/, new RegExp(`${OWNER.source} \\(q-20261201-000000000-supervisor\\)\\.`), 'an owner\'s matter named by a question id'],
      // DD R-2: only an id-shaped token reaches the owner; words alone, or a negative written otherwise, slip
      [() => "- Critical: none\n- Owner's alone: a one-way pricing call\n", EXACT("- Owner's alone: a one-way pricing call"), SLIP, 'an owner\'s matter in words, no id'],
      [() => "- Critical: none\n- Owner's alone: Nope\n", EXACT("- Owner's alone: Nope"), SLIP, 'Nope'],
      [() => "- Critical: none\n- Owner's alone: zero\n", EXACT("- Owner's alone: zero"), SLIP, 'zero'],
      [() => "- Critical: none\n- Owner's alone: All clear\n", EXACT("- Owner's alone: All clear"), SLIP, 'All clear'],
      [() => "- Critical: none\n- Owner's alone: There are none\n", EXACT("- Owner's alone: There are none"), SLIP, 'There are none'],
      [() => "- Critical: none\n- Owner's alone: ~~G3-2~~ none\n", MARKUP('strikethrough'), SLIP, 'a struck-out id before none'],
      [() => "- Critical: none\n- Owner's alone:\n  - GC2 is the owner's pricing call\n", /declares a matter only the owner settles \("- Owner's alone:  GC2 is the owner's pricing call"\)/, new RegExp(`${OWNER.source} \\(GC2\\)\\.`), 'a nested sub-item naming GC2 under an empty value'],
      [() => "- Critical: none\n- Owner's alone:\n  1. GC3 is a one-way door\n", /declares a matter only the owner settles[^]*\(GC3\)/, OWNER, 'a numbered sub-item'],
      [() => "- Critical: none\n- Owner's alone:\n\n  GC2 is theirs to settle.\n", /declares a matter only the owner settles \("- Owner's alone:  GC2 is theirs to settle\."\)/, OWNER, 'a paragraph inside the item naming GC2'],
      // under a none, anything that belongs to the item makes it no exact negative: a slip, never the owner
      [() => `${LINES}  - GC2 is the owner's pricing call\n`, EXACT("- Owner's alone: none GC2 is the owner's pricing call"), SLIP, 'a sub-item under none'],
      [() => `${LINES}pricing is theirs\n`, EXACT("- Owner's alone: none pricing is theirs"), SLIP, 'a lazy line under none'],
      [() => `${LINES}  - nothing owner-only here\n`, EXACT("- Owner's alone: none nothing owner-only here"), SLIP, 'a negative child line'],
      [() => "- Critical: none\n- Owner alone: GC2\n", /declares a matter only the owner settles \("- Owner's alone: GC2"\)/, OWNER, 'Owner alone'],
      [() => "- Critical: none\n- Owner\\'s alone: GC2\n", /declares a matter only the owner settles \("- Owner's alone: GC2"\)/, OWNER, 'a backslash-escaped apostrophe'],
      [() => "- Critical: none\n- \u041ewner’s \u0430lone\uff1a GC2\n", /declares a matter only the owner settles \("- Owner's alone: GC2"\)/, OWNER, 'Cyrillic look-alikes, a curly apostrophe and a full-width colon'],
      [() => "- Critical: none\n- Owner&#39;s alone&#58; GC2\n", /declares a matter only the owner settles \("- Owner's alone: GC2"\)/, OWNER, 'HTML entities'],
      // DD R-1: markup the kit can't read as shown slips, never lands
      [() => "- Critical: none\n- Own\u200ber's al\u00adone: GC2\n", MARKUP('a soft hyphen or a zero-width character'), SLIP, 'format characters in the label'],
      [() => `- Crit&shy;ical: G3-2 data loss\n${LINES}`, MARKUP('a named HTML entity'), SLIP, 'a &shy; in a second Critical label'],
      [() => `${LINES}\nCrit<a>ical</a> data loss in G3-2.\n`, MARKUP('an inline HTML tag'), SLIP, 'a tag inside the word'],
      [() => `${LINES}\ncrit<wbr>ical data loss in G3-2.\n`, MARKUP('an inline HTML tag'), SLIP, 'a <wbr> inside the word'],
      [() => `${LINES}\n[Crit](#)[ical](#) data loss in G3-2.\n`, CRITW, SLIP, 'a word split over two links'],
      [() => "- [Crit](#)[ical](#): G3-2\n- Owner's alone: none\n", /graph-3\.md declares a Critical \("- Critical: G3-2"\)/, BLOCKED, 'a Critical label split over two links'],
      [() => `${LINES}\nCrit&ZeroWidthSpace;ical data loss.\n`, MARKUP('a named HTML entity'), SLIP, 'a &ZeroWidthSpace; split'],
      [() => `${LINES}\nCrit&zwnj;ical data loss.\n`, MARKUP('a named HTML entity'), SLIP, 'a &zwnj; split'],
      [() => `${LINES}\nCrit&#8203;ical data loss.\n`, MARKUP('a soft hyphen or a zero-width character'), SLIP, 'a numeric zero-width space'],
      [() => "- Critical: none\n- Own&shy;er's alone: G3-2 pricing call\n- Owner's alone: none\n", MARKUP('a named HTML entity'), SLIP, 'a &shy; in a second owner label'],
      [(t) => t.replace('\nVerdict:', '\n| Id | Severity |\n|---|---|\n| GC9 | Crit&shy;ical |\n\nVerdict:'), MARKUP('a named HTML entity'), SLIP, 'a &shy; in a second table\'s cell'],
      [() => `${LINES}\ncr\u0131tical data loss in G3-2.\n`, CRITW, SLIP, 'a dotless i'],
      [() => `${LINES}\nCritica1 data loss in G3-2.\n`, CRITW, SLIP, 'a 1 for l'],
      [() => `${LINES}\nOwner's aIone: G3-2\n`, SCAN, SLIP, 'a capital I for l in alone'],
      [() => `${LINES}\n0wner only: G3-2\n`, SCAN, SLIP, 'a 0 for o in owner'],
      // DE-3: a severity cell naming Critical is a table Critical
      [() => LINES, /graph-3\.md has a Critical row \(GC1\)/, BLOCKED, 'a Critical (data loss) severity cell', (t) => t.replace('| GC1 | Important', '| GC1 | Critical (data loss)')],
      [() => LINES, /graph-3\.md has a Critical row \(GC1\)/, BLOCKED, 'an Important (maybe Critical) severity cell', (t) => t.replace('| GC1 | Important', '| GC1 | Important (maybe Critical)')],
      // a Critical never goes to the owner: blocked, the supervisor's
      [() => "- Critical: data loss on export\n- Owner's alone: none\n", /graph-3\.md declares a Critical \("- Critical: data loss on export"\)/, BLOCKED, 'a Critical in words'],
      [() => "- Critical: GC2\n- Owner's alone: none\n", /graph-3\.md declares a Critical \("- Critical: GC2"\)/, BLOCKED, 'a Critical line naming an id'],
      [() => "- Critical: none. Important: GC1, GC2, GC3.\n- Owner's alone: none\n", EXACT('- Critical: none. Important: GC1, GC2, GC3.'), SLIP, 'a Critical negative with more on it'],
      [() => "- Critical: none\n  - GC2 loses data\n- Owner's alone: none\n", EXACT('- Critical: none GC2 loses data'), SLIP, 'a child under a Critical none'],
      // a Critical never reaches the owner (CZ-1)
      [() => "- Critical: none\n- Owner's alone: GC2 (Critical)\n", /graph-3\.md declares a Critical \("- Owner's alone: GC2 \(Critical\)"\)/, BLOCKED, 'a Critical on the Owner\'s alone line'],
      // the word critical anywhere else is a slip, with words saying so (CZ-1, CZ-3)
      [() => `${LINES}\nGC2 (Critical) stays open.\n`, CRITW, SLIP, 'a finding called Critical in prose'],
      [() => `${LINES}\nG9 (severity: Critical) is open.\n`, CRITW, SLIP, 'a severity in prose'],
      [() => `${LINES}\n## Critical\n\nGC2 loses data.\n`, CRITW, SLIP, 'a Critical heading'],
      [() => `${LINES}\nF13-1 (Critical): fixed.\n`, CRITW, SLIP, 'a fixed Critical in prose'],
      [() => `${LINES}\n**CRITICAL:** GC2\n`, CRITW, SLIP, 'a bold uppercase label'],
      [(t) => t.replace('\nVerdict:', '\n| Id | Severity |\n|---|---|\n| GC9 | Critical |\n\nVerdict:'), /graph-3\.md has a Critical row \(GC9\)/, BLOCKED, 'a Critical row in a second table'],
      [(t) => t.replace('\nVerdict:', '\n<table><tr><td>GC9</td><td><b>Critical</b></td></tr></table>\n\nVerdict:'), /graph-3\.md has a cell reading Critical in a table/, BLOCKED, 'an HTML table'],
      [(t) => t.replace(/^(\|.*)$/gm, '> $1').replace('| GC1 | Important', '| GC1 | Critical'), /graph-3\.md has a cell reading Critical in a table/, BLOCKED, 'a blockquoted Critical row'],
      [() => "- Critical: none\n- Owner's alone: GC2\n", /graph-3\.md has a Critical row \(GC1\)/, BLOCKED, 'a Critical beside an owner\'s matter', (t) => t.replace('| GC1 | Important', '| GC1 | Crit\u0456cal')],
      [() => LINES, /graph-3\.md has a Critical row \(GC1\)/, BLOCKED, 'a full-width Critical cell', (t) => t.replace('| GC1 | Important', '| GC1 | \uff23\uff52\uff49\uff54\uff49\uff43\uff41\uff4c')],
      // what the broad scan finds outside the two lines: a slip, never the owner
      [() => `${LINES}\nOwner\\'s alone: GC2\n`, SCAN, SLIP, 'an escaped label outside its line'],
      [() => `${LINES}\n~~~\n- Owner's alone: GC2\n~~~\n`, SCAN, SLIP, 'a line in a fence'],
      [() => `${LINES}> - Owner's alone: GC2\n`, SCAN, SLIP, 'a blockquote'],
      // CZ-7: full width reads as plain (NFKC)
      [() => `${LINES}\n\uff0d \uff2f\uff57\uff4e\uff45\uff52's alone\uff1a GC2\n`, /graph-3\.md has 2 "- Owner's alone:" lines/, SLIP, 'a full-width second label'],
      [() => `${LINES}\nGC2 is for the owner to decide.\n`, SCAN, SLIP, 'an owner\'s matter in prose'],
      [() => `${LINES}\nGC2: the owner must settle this one-way door.\n`, SCAN, SLIP, 'the owner settling a one-way door in prose'],
      [() => `${LINES}\nA comment opens with \`<!--\` in markdown.\n`, /graph-3\.md has an HTML comment \("<!--"\)/, SLIP, 'an unclosed <!-- in inline code'],
      [(t) => t.replace("- Owner's alone: none\n\n", "- Owner's alone: none\n"), /graph-3\.md has a table straight after its "- Owner's alone:" line/, SLIP, 'a table with no blank line'],
    ];
    for (const [make, re, route, when, more] of lines) {
      reviews(3, planned, rows3, [['DC1', 'Important']]);
      const t = fs.readFileSync(g3w, 'utf8');
      const made = make.length ? make(t) : t.replace(LINES, make());
      write(g3w, more ? more(made) : made);
      commit(when);
      const said = gate(ruling).said;
      refused({ status: 1, said }, re, when);
      assert.match(said, route, `its route: ${when}`);
      if (route !== OWNER && !String(route).includes('ask the owner')) assert.doesNotMatch(said, /devteam\.mjs ask/, `no ask: ${when}`);
      assert.doesNotMatch(gate(null).said, /after pass 3 the supervisor may rule/, `no hint: ${when}`);
      F.g(['reset', '-q', '--hard', capped], wt);
    }
    // two records for one pass of a track is a slip
    reviews(3, planned, rows3, [['DC1', 'Important']]);
    fs.copyFileSync(g3w, path.join(wt, 'docs/devteam/project/reviews/cards/graph-03.md'));
    commit('two files for pass 3');
    refused(gate(ruling), /is one of 2 records for graph pass 3 of its track \(graph-03\.md, graph-3\.md|graph-3\.md, graph-03\.md\): a pass has one record; the way on: another pass/, 'two files for one pass');
    F.g(['reset', '-q', '--hard', capped], wt);
    // without a ruling, validate and a bare check-pr name what bars one and the way on too
    reviews(3, planned, rows3, [['DC1', 'Important']], ['none', 'GC2']);
    commit('an owner\'s matter, no ruling yet');
    const noRuling = gate(null);
    assert.notEqual(noRuling.status, 0, noRuling.said);
    assert.match(noRuling.said, /the latest graph review is not APPROVE; no ruling can stand in: graph-3\.md declares a matter only the owner settles[^]*The way on: ask the owner, devteam\.mjs ask/, noRuling.said);
    assert.match(F.run(wt, ['validate', '--strict', '--plan', 'cards'], F.SUP).out, /no ruling can stand in: graph-3\.md declares a matter only the owner settles[^]*The way on: ask the owner/, 'validate too');
    // and the design line, whose own records would take one, says what it waits on
    assert.match(noRuling.said, /the latest design review is not APPROVE; no ruling can stand in until the graph review can take one \(its line says why and the way on\)/, noRuling.said);
    F.g(['reset', '-q', '--hard', capped], wt);
    // the shapes that read as none land: any case, a period, markup around it, a clear negative,
    // the label's other spellings, CRLF line ends
    const fine = [
      ["- Critical: None.\n- Owner's alone: NONE\n", 'None. and NONE'],
      ["- Critical: `none`\n- Owner's only: **none**\n", 'markup around none; Owner\'s only'],
      ["- Critical: none found\n- Owners alone: N/A\n\n```code```\n", 'none found, N/A; Owners alone; a one-line ``` opens no fence'],
      ["- Critical: nothing\n- Owner's alone: no.\n", 'nothing, no.'],
      // DD R-2: a negative behind punctuation or a task box reads as none
      ["- Critical: (none)\n- Owner's alone: \"none\"\n", '(none) and "none"'],
      ["- Critical: \u2013 none\n- Owner's alone: [x] none\n", '– none and [x] none'],
      // code spans and autolinks hold no tag
      ["- Critical: none\n- Owner's alone: none\n\nRun `merge --plan cards --ruling <d-id>`; see <https://example.com/x>.\n", 'a placeholder in code, an autolink'],
      ["- Critical: none\n- Owner's alone: none\n\nThe critical path is unchanged; GC3 is not critical, and there is no critical gap.\n", 'critical path, not critical, no critical'],
      ["- Critical: none\n- Owner's alone: none\n\nGC1 holds; see the One-way doors section, where a one-way door is named.\n", 'a one-way door, the design\'s own word, is no trigger'],
    ];
    for (const [two, when, crlf] of [...fine, [LINES, 'CRLF line ends', true]]) {
      tick();
      reviews(3, planned, rows3, [['DC1', 'Important']]);
      const t = fs.readFileSync(g3w, 'utf8').replace(LINES, two);
      write(g3w, crlf ? t.replace(/\n/g, '\r\n') : t);
      const fineAt = commit(when).slice(0, 12);
      const landed = gate(decide(`cards: graph-3.md GC1-GC3 and design-3.md DC1 fixed at ${fineAt}`));
      assert.equal(landed.status, 0, `${when}: ${landed.said}`);
      F.g(['reset', '-q', '--hard', capped], wt);
    }
    // an earlier pass is read by its verdict word and sha, text after them aside; and it needs its reviewer
    tick();
    { const g2 = path.join(wt, 'docs/devteam/project/reviews/cards/graph-2.md'); write(g2, fs.readFileSync(g2, 'utf8').replace(/^(Verdict: CHANGES [0-9a-f]{40})$/m, '$1 (three Importants)')); }
    const textAt = commit('text after an earlier pass\'s sha').slice(0, 12);
    const textAfter = gate(decide(`cards: graph-3.md GC1-GC3 and design-3.md DC1 fixed at ${textAt}`));
    assert.equal(textAfter.status, 0, `text after an earlier pass's sha: ${textAfter.said}`);
    F.g(['reset', '-q', '--hard', capped], wt);
    tick();
    { const g2 = path.join(wt, 'docs/devteam/project/reviews/cards/graph-2.md'); write(g2, fs.readFileSync(g2, 'utf8').replace('- Reviewer: reviewer-b\n', '')); }
    const noRevAt = commit('an earlier pass with no reviewer').slice(0, 12);
    const noRevRuling = decide(`cards: graph-3.md GC1-GC3 and design-3.md DC1 fixed at ${noRevAt}`);
    refused(gate(noRevRuling), /graph-3\.md is no pass 3: graph-2\.md has no "- Reviewer:" line; the way on: fill it in/, 'an earlier pass with no reviewer');
    { const g2 = path.join(wt, 'docs/devteam/project/reviews/cards/graph-2.md'); write(g2, fs.readFileSync(g2, 'utf8').replace(/^/, '- Reviewer: reviewer-b\n')); }
    commit('its reviewer filled in');
    const revFilled = gate(noRevRuling);
    assert.equal(revFilled.status, 0, `the way on: the reviewer filled in: ${revFilled.said}`);
    F.g(['reset', '-q', '--hard', capped], wt);
    // the latest record's Verdict line with text after its sha says so, with the way on
    { const g3 = path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md'); write(g3, fs.readFileSync(g3, 'utf8').replace(/^(Verdict: CHANGES [0-9a-f]{40})$/m, '$1 (see GC1)')); }
    commit('text after the latest sha');
    refused(gate(ruling), /graph-3\.md's Verdict line has more on it than "Verdict: CHANGES <sha>"[^]*the way on: write that line as quality\.md §3 has it/, 'text after the latest sha');
    F.g(['reset', '-q', '--hard', capped], wt);
    // nothing the record wrote reaches the command: a probe in the owner's line stays out of the
    // ask, which names the path and the ids alone; one in a Critical row asks nothing
    reviews(3, planned, rows3, [['DC1', 'Important']], ['none', 'GC2 $(touch /tmp/pwned) `id`']);
    commit('a probe in the lines');
    const probe = /devteam\.mjs ask [^;]*;/.exec(gate(ruling).said)?.[0] ?? '';
    assert.match(probe, /--question "plan-cards: project\/reviews\/cards\/graph-3\.md declares a matter only the owner settles \(GC2\)\. How should the plan go\?"/, probe);
    assert.doesNotMatch(probe, /\$\(|`|pwned/, probe);
    F.g(['reset', '-q', '--hard', capped], wt);
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Critical', 'planning.md D4', 'defect: $(touch /tmp/pwned) and `id`']], [['DC1', 'Important']]);
    commit('a probe in a Critical row');
    assert.doesNotMatch(gate(ruling).said, /devteam\.mjs ask/, 'a Critical row asks nothing');
    F.g(['reset', '-q', '--hard', capped], wt);
    // a slip goes to another pass, and the engine takes it: pass 4 in the format, and a ruling lands on it
    tick();
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Major']], [['DC1', 'Important']]);
    commit('a Major at pass 3');
    refused(gate(ruling), /"Major"[^]*; the way on: another pass/, 'a Major at pass 3');
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-4.md'), rec(planned, 'CHANGES', [['GC1', 'Important'], ['GC2', 'Important']]));
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"GC1, GC2 fixed after pass 4"}'], PL);
    const pass4At = commit('pass 4 in the format, then the fixes').slice(0, 12);
    const p4 = gate(decide(`cards: graph-4.md GC1, GC2 and design-3.md DC1 fixed at ${pass4At}`));
    assert.equal(p4.status, 0, `a ruling on pass 4 after a slip at pass 3: ${p4.said}`);
    F.g(['reset', '-q', '--hard', capped], wt);
    // the owner's alone in the design track: no hint on either line, and the design record refuses
    reviews(3, planned, rows3, [['DC1', 'Important']], ['none', 'none'], ['none', 'DC1']);
    commit('owner\'s alone in design');
    const oneHint = gate(null);
    assert.match(oneHint.said, /the latest graph review is not APPROVE; no ruling can stand in until the design review can take one/, oneHint.said);
    assert.doesNotMatch(oneHint.said, /after pass 3 the supervisor may rule/, 'no hint on either line while the design track bars a ruling');
    refused(gate(ruling), /design-3\.md declares a matter only the owner settles[^]*--question "plan-cards: project\/reviews\/self-serve-billing\/design-3\.md declares/, 'the design track\'s owner\'s matter');
    F.g(['reset', '-q', '--hard', capped], wt);
    // an owner's matter worded in a finding, with both lines none, is a slip (the scan), never the
    // owner's; a word like "critical path" is no label and lands
    reviews(3, planned, [['GC1', 'Important', 'constitution §4', 'defect: not a one-way door, nothing owner-only'], ['GC2', 'Important', 'quality.md §3'], ['GC3', 'Important', 'planning.md §1']], [['DC1', 'Important']]);
    commit('owner words in a finding');
    const worded = gate(ruling).said;
    assert.match(worded, /graph-3\.md has an owner's matter or a declaration label outside its line[^]*; the way on: another pass/, worded);
    assert.doesNotMatch(worded, /devteam\.mjs ask/, worded);
    F.g(['reset', '-q', '--hard', capped], wt);
    tick();
    reviews(3, planned, [['GC1', 'Important', 'constitution §4', 'defect: on the critical path'], ['GC2', 'Important', 'quality.md §3'], ['GC3', 'Important', 'planning.md §1']], [['DC1', 'Important']]);
    // (a pass 3 rewritten voids the fixes' commit, so this ruling names the rewrite's)
    const otherAt = commit('words that once stopped a ruling').slice(0, 12);
    const other = gate(decide(`cards: graph-3.md GC1-GC3 and design-3.md DC1 fixed at ${otherAt}`));
    assert.equal(other.status, 0, `the critical path, both lines none: ${other.said}`);
    F.g(['reset', '-q', '--hard', capped], wt);
    // the record format quality.md shows (heading, Reviewer, Date, Reviewed, the two lines, table, Verdict) lands
    tick();
    const shown = (sha, id) => `# Graph review, pass 3\n\n- Reviewer: reviewer-b (fresh subagent, claude-opus)\n- Date: 2026-11-20T19:40Z\n- Reviewed: ${sha.slice(0, 4)}…${sha.slice(-4)} (the whole branch)\n- Critical: none\n- Owner's alone: none\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n| ${id} | Important | L-LOGIC-3 | src/domain/session.ts:41 | defect: error returned as a string, not the typed sum | |\n| ${id}b | Minor | spec §3 | src/domain/session.ts:70 | other: expiry comment restates the code | |\n\nVerdict: CHANGES ${sha}\n`;
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md'), shown(planned, 'GC1'));
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"GC1 fixed, as the format shows"}'], PL);
    const shownAt = commit('pass 3 in the format quality.md shows').slice(0, 12);
    const fmt = gate(decide(`cards: graph-3.md GC1 and design-3.md DC1 fixed at ${shownAt}`));
    assert.equal(fmt.status, 0, `the format quality.md shows: ${fmt.said}`);
    // a Reviewer line filled in after the commit the ruling names (a mechanical fill-in) changes nothing
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md'), shown(planned, 'GC1').replace('- Reviewer: reviewer-b (fresh subagent, claude-opus)\n', ''));
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"GC1 fixed, its reviewer unnamed"}'], PL);
    const unnamedAt = commit('pass 3 with no Reviewer line, then the fixes').slice(0, 12);
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md'), shown(planned, 'GC1'));
    commit('its Reviewer line filled in');
    const filled = gate(decide(`cards: graph-3.md GC1 and design-3.md DC1 fixed at ${unnamedAt}`));
    assert.equal(filled.status, 0, `a Reviewer line filled in after the named commit: ${filled.said}`);
    F.g(['reset', '-q', '--hard', capped], wt);
    // an Important in markup is still one the ruling must name
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Important'], ['GC3', 'Important'], ['GC5', '**Important**']], [['DC1', 'Important']]);
    commit('a marked-up Important at pass 3');
    refused(gate(ruling), /d-\S+ doesn't name graph-3\.md's GC5/, 'a marked-up Important');
    F.g(['reset', '-q', '--hard', capped], wt);
    // each stage reads its own folder alone: a design record in the feature's folder, or a graph
    // record in the design's (another feature named as this one's design writes its graph there),
    // is no record of this plan's
    tick();
    write(path.join(wt, 'docs/devteam/project/reviews/cards/design-4.md'), rec(capped, 'CHANGES', [['DC7', 'Important']], ['DC7', 'none']));
    write(path.join(wt, 'docs/devteam/project/reviews/self-serve-billing/graph-4.md'), rec(capped, 'CHANGES', [['GC7', 'Critical']], ['GC7', 'none']));
    commit('records in the other stage\'s folder');
    const folders = gate(ruling);
    assert.equal(folders.status, 0, `records in the other stage's folder: ${folders.said}`);
    // every record in either folder still has its reviewer named, whatever its stage
    write(path.join(wt, 'docs/devteam/project/reviews/self-serve-billing/graph-4.md'), rec(capped, 'CHANGES', [['GC7', 'Important']]).replace('- Reviewer: reviewer-b\n', ''));
    commit('a stray record with no reviewer');
    refused(gate(ruling), /review graph-4\.md has no "- Reviewer:" line/, 'a stray record with no reviewer');
    F.g(['reset', '-q', '--hard', capped], wt);
    // an empty latest record is no review
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md'), '');
    commit('an empty pass 3');
    refused(gate(ruling), /graph-3\.md has no verdict: an empty or unfinished record is no review/, 'an empty latest pass');
    F.g(['reset', '-q', '--hard', capped], wt);
    // the same in the design track
    reviews(3, planned, rows3, [['DC1', 'Critical']]);
    commit('a Critical at design pass 3');
    refused(gate(ruling), /design-3\.md has a Critical row \(DC1\); a Critical goes to the supervisor as blocked/, 'a design Critical at pass 3');
    F.g(['reset', '-q', '--hard', capped], wt);
    // the way on the refusal names is one the engine takes: the owner's question as given, their
    // answer, the plan revised to it and reviewed again, landing on that pass's APPROVE
    reviews(3, planned, rows3, [['DC1', 'Important']], ['none', 'GC2']);
    commit('an owner\'s matter at pass 3');
    const way = gate(ruling).said;
    assert.doesNotMatch(way, /<what you would do>/, 'no placeholder recommendation');
    const asked = /devteam\.mjs ask --question ("[^"]*") --goal (g-[A-Za-z0-9_-]+) --links '([^']*)' --stake 2 --urgency 2 /.exec(way);
    assert.ok(asked, way);
    assert.equal(asked[2], goal, 'the question is on the feature\'s goal');
    assert.deepEqual(JSON.parse(asked[3]), [{ title: 'graph-3.md', ref: 'plan/cards', path: 'docs/devteam/project/reviews/cards/graph-3.md' }], 'the record, linked on the plan branch');
    // the planner hands the findings over; the owner's answer comes back as the supervisor's move
    const early = F.ok(wt, ['send', 'supervisor', 'cards: pass 3 declares an owner\'s matter', '--kind', 'blocked'], PL).split('\n')[0].trim();
    const cardsMove = () => JSON.parse(F.sup(['moves', '--json'])).moves.find((m) => m.subject === 'planner:cards');
    const qid = F.sup(['ask', '--question', JSON.parse(asked[1]), '--goal', asked[2], '--links', asked[3], '--recommendation', 'keep cards first', '--stake', '2', '--urgency', '2']).split('\n')[0].trim();
    assert.match(qid, /^q-/, qid);
    assert.deepEqual([cardsMove()?.move, cardsMove()?.holder], ['answer-question', 'owner'], 'the owner holds it while the question is open');
    F.owner(['answer', qid, 'yes, cards first']);
    assert.deepEqual([cardsMove()?.move, cardsMove()?.holder], ['answer-planner', 'supervisor'], 'answered, the planner\'s message is the supervisor\'s move');
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', `{"notes":"cards first, as the owner answered (${qid})"}`], PL);
    const revised = commit('revised to the owner\'s answer');
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-4.md'), rec(revised, 'APPROVE', []));
    write(path.join(wt, 'docs/devteam/project/reviews/self-serve-billing/design-4.md'), rec(revised, 'APPROVE', []));
    commit('pass 4 approves');
    const wayOn = gate(null);
    assert.equal(wayOn.status, 0, `the way on lands: ${wayOn.said}`);
    F.g(['reset', '-q', '--hard', capped], wt);

    // the plan changed after the commit the ruling names: it no longer holds
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', '{"size":"M"}'], PL);
    commit('after the ruling');
    refused(gate(ruling), /d-\S+ names no commit that holds at the head/, 'a plan changed after the ruling');
    F.g(['reset', '-q', '--hard', capped], wt);

    // merge takes --ruling only with --plan
    assert.match(F.fails(['merge', 'card-01-capture', '--ruling', ruling], F.SUP), /--ruling <d-…> goes with merge --plan <feature>/);

    // it lands under the ruling: merge --plan --ruling records it on the act, and main's validate reads it there
    F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
    const body = path.join(F.base, 'pr-cards.md');
    write(body, '# plan-cards: cards\n\nCards.\n\n## One-way doors\n\nNone.\n');
    const NOT = /the latest (graph|design) review is not APPROVE/;
    refused((() => { const r = F.run(F.old, ['merge', '--plan', 'cards', '--no-gates', '--title', 'plan-cards: cards', '--body-file', body], F.SUP); return { status: r.status, said: `${r.out}\n${r.err}` }; })(), NOT, 'merge --plan with no ruling');
    // merge checks the ruling's class and plan itself
    assert.match(F.fails(['merge', '--plan', 'cards', '--no-gates', '--ruling', decide(`cards: graph-3.md, design-3.md: GC1-GC3 and DC1 fixed at ${at4}`, 'replan-within-feature'), '--title', 'plan-cards: cards', '--body-file', body], F.SUP), /--ruling d-\S+ is not the supervisor's approve-feature-plan decision/);
    const preMerge = F.g(['rev-parse', 'origin/main'], F.old);
    // the ruling is the decision the merge carries out: a --decision beside it is refused
    const approval = tick() && F.sup(['decide', '--class', 'approve-feature-plan', '--scope', 'plan-cards', '--refs', 'plan-cards', '--', 'cards: approve the plan as revision 4 reads']).split('\n')[0].trim();
    assert.match(F.fails(['merge', '--plan', 'cards', '--no-gates', '--ruling', ruling, '--decision', approval, '--title', 'plan-cards: cards', '--body-file', body], F.SUP), /--ruling is the decision this merge carries out: give it alone, without --decision/);
    F.sup(['merge', '--plan', 'cards', '--no-gates', '--ruling', ruling, '--title', 'plan-cards: cards', '--body-file', body]);
    const planAct = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((x) => x.class === 'approve-feature-plan').pop();
    assert.equal(planAct.ruling, ruling, 'the act names the ruling');
    assert.equal(planAct.decision, ruling, 'and cites it as its decision');
    assert.match(planAct.what, new RegExp(`; under ruling ${ruling}`), 'and says so');
    // main's checkout as merge left origin's main: the landed plan in its tree
    F.g(['fetch', '-q', 'origin'], F.old);
    F.g(['merge', '-q', '--ff-only', 'origin/main'], F.old);
    const v = F.run(F.old, ['validate'], F.SUP);
    assert.match(v.out, /1 feature\(s\)/, `main's validate reads the landed plan: ${v.out}`);
    assert.doesNotMatch(`${v.out}\n${v.err}`, NOT, `landed under the ruling: ${v.out}`);
    // main's history may change under a landed plan: a disposition filled in later, a squash landing.
    // Its merge act's ruling is trusted then, so nothing there refuses the fleet's next merge.
    const landedOk = (when) => { const r = F.run(F.old, ['validate'], F.SUP); assert.equal(r.status, 0, `${when}: ${r.out}\n${r.err}`); assert.doesNotMatch(r.out, NOT, when); };
    tick();
    const g3 = path.join(F.old, 'docs/devteam/project/reviews/cards/graph-3.md');
    write(g3, fs.readFileSync(g3, 'utf8').replace('| defect: a gap | |', '| defect: a gap | fixed |'));
    F.g(['commit', '-qam', 'dispose GC1 on main'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    landedOk('a disposition filled in on main after the ruling');
    tick();
    F.g(['reset', '-q', '--hard', preMerge], F.old);
    F.g(['merge', '-q', '--squash', 'plan/cards'], F.old);
    F.g(['commit', '-qm', 'plan-cards: cards (squashed)'], F.old);
    F.g(['push', '-q', '-f', 'origin', 'main'], F.old);
    landedOk('a squash landing, its records committed after the ruling');

    // a ruling given where every latest review already says APPROVE is not used, so nothing records it
    const wb = path.join(F.base, 'plan-billing');
    F.g(['worktree', 'add', '-q', '-b', 'plan/billing', wb, 'origin/main'], F.old);
    const PB = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'billing' };
    write(path.join(wb, 'docs/devteam/project/designs/billing.md'), '# Design: billing\n\nBuilds on [the spine](self-serve-billing.md) (designs/self-serve-billing.md).\n\n## TL;DR\n\n- invoices\n\n## Goals\n\nadmins pay alone\n');
    F.ok(wb, ['feature', 'add', 'billing', '--json', JSON.stringify({ title: 'Billing', goals: [goal], preconditions: [`${goal}#2`], design: 'project/designs/billing.md', stories: [{ id: 'BILL-S1', text: 'admin sees an invoice', release: 'v0.2.0' }] })], PB);
    F.ok(wb, ['ticket', 'add', 'bill-01-invoice', '--json', JSON.stringify({ title: 'invoice', feature: 'billing', component: 'bill', kind: 'build', size: 'S', risk: 'normal', serves: ['BILL-S1'], depends_on: [], touches: ['bill/**'], done_when: ['invoice test passes in CI'] })], PB);
    F.g(['add', '-A'], wb); F.g(['commit', '-qm', 'plan billing'], wb);
    const bsha = F.g(['rev-parse', 'HEAD'], wb);
    write(path.join(wb, 'docs/devteam/project/reviews/billing/graph-1.md'), rec(bsha, 'APPROVE', []));
    write(path.join(wb, 'docs/devteam/project/reviews/billing/design-1.md'), rec(bsha, 'APPROVE', []));
    F.g(['add', '-A'], wb); F.g(['commit', '-qm', 'billing reviews'], wb);
    F.g(['push', '-q', '-f', 'origin', 'plan/billing'], wb);
    // a forge's bare check of billing's PR while the log doesn't hold the act that landed cards under
    // its ruling yet (a CI runner reads only the landed log): billing's PR changes no file of cards'
    // plan, so cards is not judged at the cap there; it warns, and the PR passes
    {
      const snap = F.snapLog();
      const actOf = new RegExp(`"class"\\s*:\\s*"approve-feature-plan".*"ruling"\\s*:\\s*"${ruling}"|"ruling"\\s*:\\s*"${ruling}".*"class"\\s*:\\s*"approve-feature-plan"`);
      let dropped = 0;
      for (const f of fs.readdirSync(F.logDir)) {
        const lf = path.join(F.logDir, f);
        const kept = fs.readFileSync(lf, 'utf8').split('\n').filter((l) => !(actOf.test(l) && ++dropped));
        fs.writeFileSync(lf, kept.join('\n'));
      }
      const lag = F.run(F.old, ['check-pr', '--head-ref', 'plan/billing', '--sha', F.g(['rev-parse', 'HEAD'], wb), '--title', 'plan-billing: billing'], F.SUP);
      // but a PR that changes cards' records is judged on cards' cap there too
      const before = F.g(['rev-parse', 'HEAD'], wb);
      const cg3 = path.join(wb, 'docs/devteam/project/reviews/cards/graph-3.md');
      write(cg3, `${fs.readFileSync(cg3, 'utf8')}\n`);
      F.g(['add', '-A'], wb); F.g(['commit', '-qm', 'touch cards\' record'], wb);
      F.g(['push', '-q', '-f', 'origin', 'plan/billing'], wb);
      const touched = F.run(F.old, ['check-pr', '--head-ref', 'plan/billing', '--sha', F.g(['rev-parse', 'HEAD'], wb), '--title', 'plan-billing: billing'], F.SUP);
      F.g(['reset', '-q', '--hard', before], wb);
      F.g(['push', '-q', '-f', 'origin', 'plan/billing'], wb);
      F.restoreLog(snap);
      assert.notEqual(touched.status, 0, `a PR that changes another plan's records is judged on its cap: ${touched.out}`);
      assert.match(touched.out, /error: feature cards: the latest graph review is not APPROVE/, touched.out);
      assert.equal(dropped, 1, 'the act that landed cards, out of the log');
      assert.equal(lag.status, 0, `another plan's bare check while the log lags: ${lag.out}\n${lag.err}`);
      assert.match(lag.out, /warn: feature cards: the latest graph review is not APPROVE/, lag.out);
    }
    const bruling = tick() && F.sup(['decide', '--class', 'approve-feature-plan', '--scope', 'plan-billing', '--', `billing: graph-1.md fixed at ${bsha.slice(0, 12)}`]).split('\n')[0].trim();
    const bbody = path.join(F.base, 'pr-billing.md');
    write(bbody, '# plan-billing: billing\n\nBilling.\n\n## One-way doors\n\nNone.\n');
    F.sup(['merge', '--plan', 'billing', '--no-gates', '--ruling', bruling, '--title', 'plan-billing: billing', '--body-file', bbody]);
    const billAct = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((x) => x.class === 'approve-feature-plan' && x.refs[0] === 'billing').pop();
    assert.equal(billAct.ruling, undefined, 'an unused ruling is not recorded');
    assert.equal(billAct.decision, undefined, 'nor cited');
    assert.doesNotMatch(billAct.what, /under ruling/);
    F.owner(['correct', bruling, '--reason', 'not needed']);
    assert.doesNotMatch(F.sup(['metrics', '--json']), /plan-ruling-corrected/, 'so its correction raises nothing');
    F.g(['fetch', '-q', 'origin'], F.old);
    F.g(['merge', '-q', '--ff-only', 'origin/main'], F.old);

    // the owner corrects the ruling after it landed: main's validate only warns (an error would refuse
    // every later plan merge), metrics raises plan-ruling-corrected and the supervisor holds the re-review
    assert.doesNotMatch(F.sup(['metrics', '--json']), /plan-ruling-corrected/, 'a ruling that stands raises nothing');
    F.owner(['correct', ruling, '--reason', 'that plan needed its fourth pass']);
    const vc = F.run(F.old, ['validate'], F.SUP);
    assert.equal(vc.status, 0, `a corrected landed ruling refuses nothing: ${vc.out}\n${vc.err}`);
    assert.match(vc.out, /warning: feature cards: the latest graph review is not APPROVE; d-\S+ was corrected/, vc.out);
    assert.match(F.sup(['metrics', '--json']), /"kind":\s*"plan-ruling-corrected"[^}]*"severity":\s*"high"|"severity":\s*"high"[^}]*"kind":\s*"plan-ruling-corrected"/, 'the high finding');
    assert.match(F.sup(['moves', '--holder', 'supervisor']), /Re-review plan-cards: the owner corrected the ruling it landed under/, 'the move');
    assert.match(F.sup(['status']), /plan +plan-cards  landed under ruling d-\S+, which the owner corrected; next: .*Re-review plan-cards/, 'status names it and its move');
    // on next-move@1's record:<act-id>, as test/fixtures/next-moves/ruling-corrected.json holds it
    const rm = JSON.parse(F.sup(['moves', '--json'])).moves.find((m) => m.move === 're-review-plan');
    // one move for it: no repair move beside the re-review
    assert.deepEqual(JSON.parse(F.sup(['moves', '--json'])).moves.filter((m) => m.subject === `record:${ruling}`).map((m) => m.move), [], 'no repair-correction move on the landed ruling');
    assert.match(rm.subject, /^record:a-\S+$/);
    // the fixture is this move, its ids and times aside
    const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/next-moves/ruling-corrected.json', import.meta.url), 'utf8')).moves[0];
    const plainMove = (m) => ({ ...m, subject: 'record:a', ref: { ...m.ref, id: 'a' }, since: 't', words: m.words.replace(/\(d-\S+\)$/, '(d)'), command: m.command.replace(/\bd-\S+,/, 'd,').replace(/--re m-\S+$/, '--re m') });
    assert.deepEqual(plainMove(rm), plainMove(fx));
    assert.deepEqual(rm.ref, { kind: 'a', id: rm.subject.slice('record:'.length) });
    // DA-1, DD C-1/C-2, DE-1: one honest move for each state of the planner, each telling it why
    const tmux = (args) => spawnSync('tmux', args, { env: F.env({}), encoding: 'utf8' });
    const tses = sessionOf(F.old, 'capruling');
    const rr = () => JSON.parse(F.sup(['moves', '--json'])).moves.filter((m) => m.move === 're-review-plan');
    const TELL = `send plan-cards "the owner corrected ruling ${ruling}, which plan-cards landed under: re-review the plan (quality.md §3)" --kind ruling`;
    const cardsMoves = () => JSON.parse(F.sup(['moves', '--json'])).moves.filter((m) => m.subject === 'planner:cards');
    const planWin = (cmd) => { tmux(['kill-window', '-t', `${tses}:plan-cards`]); assert.equal(tmux(['new-window', '-d', '-t', tses, '-n', 'plan-cards', cmd]).status, 0); };
    assert.match(early, /^m-/, early);
    // no window: a planner started, then told (--re its own message still open to the supervisor)
    assert.equal(rm.command, `planner cards, then ${TELL} --re ${early}`, 'no window: started, then told');
    assert.equal(tmux(['new-session', '-d', '-s', tses, '-n', 'keep', 'sleep 600']).status, 0);
    try {
      // its window there, its agent exited (a shell at the prompt): resumed, then told
      planWin('sh');
      assert.deepEqual(rr().map((m) => m.command), [`planner cards --resume, then ${TELL} --re ${early}`], 'exited: resumed, then told');
      // an idle planner still running from before the correction: told alone (--resume refuses a live agent)
      planWin('sleep 600');
      assert.deepEqual(rr().map((m) => [m.holder, m.command]), [['supervisor', `${TELL} --re ${early}`]], 'live from before: told');
      // told: the move is the planner's, waiting on it, and never offers the send again
      F.sup(['send', 'plan-cards', `the owner corrected ruling ${ruling}, which plan-cards landed under: re-review the plan (quality.md §3)`, '--kind', 'ruling', '--re', early]);
      assert.deepEqual(rr().map((m) => [m.holder, m.command]), [['planner', null]], 'told: waiting on the planner');
      assert.match(rr()[0].words, /told \(m-\S+\), the planner re-reviews it/);
      // its agent exits: told before, it is resumed and told again
      planWin('sh');
      assert.deepEqual(rr().map((m) => m.command), [`planner cards --resume, then ${TELL}`], 'exited after being told: resumed, then told');
    } finally { tmux(['kill-session', '-t', tses]); }

    // the re-review: after a correction only passes numbered above those there were then count, so a pass 4 lands no new ruling;
    // three fresh passes (4, 5, 6) do
    F.g(['worktree', 'remove', '--force', wt], F.old);
    const w3 = path.join(F.base, 'replan-cards');
    F.g(['worktree', 'add', '-q', '-B', 'plan/cards', w3, 'origin/main'], F.old);
    const c3 = (msg) => { F.g(['add', '-A'], w3); F.g(['commit', '-qm', msg], w3); return F.g(['rev-parse', 'HEAD'], w3); };
    const gate3 = (r) => { F.g(['push', '-q', '-f', 'origin', 'plan/cards'], w3); const x = F.run(F.old, ['check-pr', '--head-ref', 'plan/cards', '--sha', F.g(['rev-parse', 'HEAD'], w3), '--title', 'plan-cards: cards', '--ruling', r], F.SUP); return { status: x.status, said: `${x.out}\n${x.err}` }; };
    const pass = (n, sha) => {
      write(path.join(w3, `docs/devteam/project/reviews/cards/graph-${n}.md`), rec(sha, 'CHANGES', [['GC9', 'Important']]));
      write(path.join(w3, `docs/devteam/project/reviews/self-serve-billing/design-${n}.md`), rec(sha, 'CHANGES', [['DC9', 'Important']]));
    };
    tick();
    F.ok(w3, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"re-planned after the correction"}'], PL);
    const re = c3('re-plan cards');
    // DE-1: a commit on plan/cards since the correction is the re-review under way only while its planner runs
    assert.deepEqual(rr().map((m) => m.command), [`planner cards, then ${TELL}`], 'a commit, no planner: started, then told');
    assert.equal(tmux(['new-session', '-d', '-s', tses, '-n', 'keep', 'sleep 600']).status, 0);
    try {
      planWin('sleep 600');
      // under way: the supervisor's move clears, and the planner's own (planners keeps a corrected plan's re-review) carries it
      assert.deepEqual(rr(), [], 'a commit and a running planner: under way');
      assert.equal(cardsMoves().length, 1, 'the re-review planner has its move');
      // a commit made, then the planner exited: the move stays, offering the resume
      planWin('sh');
      assert.deepEqual(rr().map((m) => m.command), [`planner cards --resume, then ${TELL}`], 'a commit, then the planner exited: resumed, then told');
      assert.deepEqual(cardsMoves(), [], 'and one move only: the planner, not running, is no planner:cards row');
    } finally { tmux(['kill-session', '-t', tses]); }
    assert.match(F.sup(['metrics', '--json']), /plan-ruling-corrected/, 'the finding stays until the re-land');
    const FLOOR3 = (n) => new RegExp(`the owner corrected a ruling on plan-cards when its passes went up to 3: a new ruling needs three passes numbered above that \\(pass 6 or later\\), and graph-${n}\\.md is pass ${n}`);
    // Dispositions filled in on the old passes after the correction (quality.md allows it) make
    // them no newer: a pass counts by its number, above the highest that existed at the correction
    for (const f of ['cards/graph-2.md', 'cards/graph-3.md', 'self-serve-billing/design-2.md', 'self-serve-billing/design-3.md']) {
      const fp = path.join(w3, 'docs/devteam/project/reviews', f);
      write(fp, fs.readFileSync(fp, 'utf8').replaceAll(/\| (defect: a gap) \| \|/g, '| $1 | fixed |'));
    }
    c3('dispositions filled after the correction');
    pass(4, re);
    c3('pass 4');
    refused(gate3(decide(`cards: graph-4.md, design-4.md: GC9 and DC9 fixed at ${re.slice(0, 12)}`)), FLOOR3(4), 'a pass 4 after the correction, the old passes disposed since');
    // nor does any history that re-dates or re-adds the records: the floor is a number the correction recorded
    const kept = F.g(['rev-parse', 'HEAD'], w3);
    const olds = ['cards/graph-1.md', 'cards/graph-2.md', 'cards/graph-3.md', 'self-serve-billing/design-1.md', 'self-serve-billing/design-2.md', 'self-serve-billing/design-3.md'].map((f) => `docs/devteam/project/reviews/${f}`);
    const histories = {
      'one new root commit': () => F.g(['reset', '-q', '--hard', F.g(['commit-tree', 'HEAD^{tree}', '-m', 'history re-dated'], w3)], w3),
      'rebase --ignore-date': () => { tick(); F.g(['rebase', '-q', '--ignore-date', '--force-rebase', 'origin/main'], w3); },
      'a squash onto main': () => { tick(); F.g(['reset', '-q', '--soft', 'origin/main'], w3); c3('plan-cards (squashed)'); },
      'deleted and re-added': () => { F.g(['rm', '-q', ...olds], w3); c3('drop the old passes'); tick(); F.g(['checkout', kept, '--', ...olds], w3); c3('add them back'); },
    };
    for (const [how, make] of Object.entries(histories)) {
      make();
      const h = F.g(['rev-parse', 'HEAD'], w3).slice(0, 12);
      refused(gate3(decide(`cards: graph-4.md, design-4.md: GC9 and DC9 fixed at ${h}`)), FLOOR3(4), `a pass 4 after ${how}`);
      F.g(['reset', '-q', '--hard', kept], w3);
    }
    // DA-4: pass 5 is still within the floor's reach (passes 4 and 5 above 3, not three)
    pass(5, re);
    const p5 = c3('pass 5').slice(0, 12);
    refused(gate3(decide(`cards: graph-5.md, design-5.md: GC9 and DC9 fixed at ${p5}`)), FLOOR3(5), 'a pass 5 after a floor of 3');
    pass(6, re);
    c3('pass 6');
    // the fixes of what pass 6 found, after it: the commit a ruling names holds the records it rules on
    F.ok(w3, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"GC9, DC9 fixed"}'], PL);
    const fix6 = c3('revision after pass 6').slice(0, 12);
    const fresh = gate3(decide(`cards: graph-6.md, design-6.md: GC9 and DC9 fixed at ${fix6}`));
    assert.equal(fresh.status, 0, `three passes since the correction: ${fresh.said}`);
    // a correction logged before corrections recorded a floor: the highest pass present now, so no
    // later ruling gets above it (that plan lands on APPROVE)
    const snap = F.snapLog();
    const rL = decide(`cards: an older ruling on graph-9.md, fixed at ${re.slice(0, 12)}`);
    F.hand('owner', { type: 'decision', op: 'set', id: rL, corrected: { reason: 'an older log' } }, 0);
    refused(gate3(decide(`cards: graph-6.md, design-6.md: GC9 and DC9 fixed at ${fix6}`)), /when its passes went up to 9: a new ruling needs three passes numbered above that \(pass 12 or later\), and graph-6\.md is pass 6/, 'a correction with no floor recorded: the larger of the pass it named and those present');
    F.restoreLog(snap);
    // and the passes present count though it named a lower one
    const rL3 = decide(`cards: an older ruling on graph-3.md, fixed at ${re.slice(0, 12)}`);
    F.hand('owner', { type: 'decision', op: 'set', id: rL3, corrected: { reason: 'an older log' } }, 0);
    refused(gate3(decide(`cards: graph-6.md, design-6.md: GC9 and DC9 fixed at ${fix6}`)), /when its passes went up to 6: a new ruling needs three passes numbered above that \(pass 9 or later\), and graph-6\.md is pass 6/, 'a correction with no floor recorded: the passes present now');
    F.restoreLog(snap);
    // a second correction records the passes there are then, on the plan branch too
    const r0 = decide(`cards: a ruling given and taken back, fixed at ${re.slice(0, 12)}`);
    F.owner(['correct', r0, '--reason', 'not yet']);
    refused(gate3(decide(`cards: graph-6.md, design-6.md: GC9 and DC9 fixed at ${fix6}`)), /when its passes went up to 6: a new ruling needs three passes numbered above that \(pass 9 or later\), and graph-6\.md is pass 6/, 'passes from before a later correction');
    // and the corrected ruling itself stands in for nothing
    refused(gate3(ruling), /d-\S+ was corrected/, 'a corrected ruling');
    // a later merge of that plan is the latest act: the old ruling carries nothing over to it
    tick();
    F.hand('supervisor', { type: 'act', id: `a-${new Date().toISOString().slice(0, 23).replace(/[-:T.]/g, '').replace(/^(\d{8})/, '$1-')}-supervisor`, class: 'approve-feature-plan', what: 'merged plan/cards again', refs: ['cards'], reversible: false }, 0);
    const vl = F.run(F.old, ['validate'], F.SUP);
    assert.notEqual(vl.status, 0, 'a re-plan merged with no ruling stands on its own reviews');
    assert.match(vl.out, /error: feature cards: the latest graph review is not APPROVE\n/, vl.out);
    assert.doesNotMatch(F.sup(['metrics', '--json']), /plan-ruling-corrected/, 'the finding clears');
    // and the old ruling, no longer what the latest merge landed under, is an ordinary correction to repair
    assert.deepEqual(JSON.parse(F.sup(['moves', '--json'])).moves.filter((m) => m.subject === `record:${ruling}`).map((m) => m.move), ['repair-correction'], 'an older ruling\'s correction is repaired as any');
    // a real re-land (merge --plan, here on APPROVE) marks every corrected ruling on that plan repaired
    tick();
    const top = F.g(['rev-parse', 'HEAD'], w3);
    write(path.join(w3, 'docs/devteam/project/reviews/cards/graph-7.md'), rec(top, 'APPROVE', []));
    write(path.join(w3, 'docs/devteam/project/reviews/self-serve-billing/design-7.md'), rec(top, 'APPROVE', []));
    c3('pass 7 approves');
    F.g(['push', '-q', '-f', 'origin', 'plan/cards'], w3);
    F.sup(['merge', '--plan', 'cards', '--no-gates', '--title', 'plan-cards: cards', '--body-file', body]);
    const repaired = (id) => JSON.parse(F.sup(['log', '--type', 'decision', '--json'])).find((x) => x.id === id)?.repaired;
    assert.equal(repaired(ruling), 'replanned', 'the re-land repaired the corrected ruling');
    assert.equal(repaired(r0), 'replanned', 'and the other corrected ruling on that plan');
    assert.deepEqual(JSON.parse(F.sup(['moves', '--json'])).moves.filter((m) => [`record:${ruling}`, `record:${r0}`].includes(m.subject)), [], 'no repair move left');
  } finally { F.done(); }
});
