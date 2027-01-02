// The pre-review self-check's list by category (worker.md §4, quality.md §3), split from
// test/pre-review-selfcheck.test.mjs for time: metrics keeps the week's blocking categories beside
// its rules, and selfcheck lists the fleet's top three categories, each with its hint, once the week
// has 20 categorised blocking findings (3 or more of a category to list it), the rule-label hints below that. Same fixture,
// test/lib/pre-review-selfcheck.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPEC, setup } from './lib/pre-review-selfcheck.mjs';
import { REVIEW_CATEGORIES } from '../docs/devteam/scripts/lib/reviews.mjs';
import { SELFCHECK_CATEGORY_HINTS } from '../docs/devteam/scripts/lib/questions.mjs';

test('A3c: the week keeps its blocking categories, and past 20 categorised ones their top three are the list', () => {
  const { F, add, commit, sc } = setup('selfcheck-categories');
  try {
    add('sc-35-cats');
    commit('sc-35-cats', { 'spec.md': SPEC });
    const today = new Date().toISOString().slice(0, 10);
    const rec = (cats) => `- Reviewer: sub\n- Date: ${today}\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${cats.map((c, i) => `| F${i + 1} | Important | worker.md §4 | spec | ${c ? `${c}: x` : 'no word'} | fixed |\n`).join('')}\nVerdict: CHANGES ${'a'.repeat(40)}\n`;
    const of = (pairs) => pairs.flatMap(([c, n]) => Array(n).fill(c));
    // 19 categorised (other counts, none does not): under the floor, the rules stay the list
    add('sc-36-other');
    commit('sc-36-other', { 'reviews/spec-1.md': rec(of([['weak-check', 8], ['code-fact', 6], ['other', 5], [null, 3]])) });
    const m = JSON.parse(F.sup(['metrics', '--json'])).reviews.by_stage.spec.last_7d;
    assert.deepEqual(m.top_blocking_categories, [{ category: 'weak-check', count: 8 }, { category: 'code-fact', count: 6 }, { category: 'other', count: 5 }, { category: 'none', count: 3 }], 'last_7d keeps every blocking category, none included');
    assert.ok(F.sup(['metrics']).split('\n').includes('blocking categories (first passes): spec weak-check 8, code-fact 6, other 5 (last 7 days weak-check 8, code-fact 6, other 5; rules worker.md §4 22)'), 'the text puts the week\'s mix beside its rules');
    const under = sc('sc-35-cats', ['spec']).out;
    assert.equal(under.rules_from, 'this fleet, last 7 days');
    assert.deepEqual(under.rules.map((r) => [r.rule, r.count]), [['worker.md §4', 22]], 'under the floor: the rule-label hints');
    // three defects pass the floor: the top three categories with a hint (other has none), one hint each
    add('sc-37-more');
    commit('sc-37-more', { 'reviews/spec-1.md': rec(['defect', 'defect', 'defect']) });
    const over = sc('sc-35-cats', ['spec']).out;
    assert.equal(over.rules_from, "this fleet's blocking categories, last 7 days, of 22");
    assert.deepEqual(over.rules.map((r) => [r.rule, r.count]), [['weak-check', 8], ['code-fact', 6], ['defect', 3]]);
    assert.match(over.rules[0].hint, /go red on its own assertion/);
    assert.match(over.rules[1].hint, /read or run today, not recalled/);
    // a category is ticked by its word like a rule by its name
    const ev = 'checked every row of the acceptance table';
    assert.equal(sc('sc-35-cats', ['spec', '--tick', `weak-check: ${ev}`, `code-fact: ${ev}`, `defect: ${ev}`]).out.ok, true);
  } finally { F.done(); }
});

test('A3d: past the floor, a category with under 3 of its own is not listed; too few left, the rules are', () => {
  const { F, add, commit, sc } = setup('selfcheck-categories-each');
  try {
    add('sc-38-cats');
    commit('sc-38-cats', { 'spec.md': SPEC });
    const today = new Date().toISOString().slice(0, 10);
    const rec = (cats) => `- Reviewer: sub\n- Date: ${today}\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${cats.map((c, i) => `| F${i + 1} | Important | worker.md §4 | spec | ${c}: x | fixed |\n`).join('')}\nVerdict: CHANGES ${'a'.repeat(40)}\n`;
    // 19 other and 1 weak-check: 20 categorised, but one weak-check is no pattern
    add('sc-39-other');
    commit('sc-39-other', { 'reviews/spec-1.md': rec([...Array(19).fill('other'), 'weak-check']) });
    const one = sc('sc-38-cats', ['spec']).out;
    assert.equal(one.rules_from, 'this fleet, last 7 days', 'no category with 3: the rules');
    assert.deepEqual(one.rules.map((r) => r.rule), ['worker.md §4']);
    // two more weak-checks make 3: listed alone, code-fact with 2 still left out
    add('sc-40-more');
    commit('sc-40-more', { 'reviews/spec-1.md': rec(['weak-check', 'weak-check', 'code-fact', 'code-fact']) });
    const three = sc('sc-38-cats', ['spec']).out;
    assert.deepEqual(three.rules.map((r) => [r.rule, r.count]), [['weak-check', 3]]);
  } finally { F.done(); }
});

test('A3e: every category word but other has a self-check hint, and no hint names another word', () => {
  assert.deepEqual(Object.keys(SELFCHECK_CATEGORY_HINTS).sort(), REVIEW_CATEGORIES.filter((c) => c !== 'other').sort());
});
