// The owner approves each version of the strategy, project/self.md and project/exterior.md (kit-138).
// This part (PR #972): the owner's first yes approves, so nothing forces the same question twice. ask
// refuses an owner-decision with no --recommendation in a class whose answer --approved takes only as
// recommended, and never picks one itself ("as drafted" doesn't say which draft: the question may);
// an older question asked with none approves nothing, and asking it again says why.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { setup } from './lib/kit-1204-world-approval.mjs';

const { FILES, refused, world, json, write, SUP } = await setup();

test('ask refuses an approval question with no --recommendation, and never takes a choice as one; a given one approves the draft', () => {
  const W = world('wa-first-yes');
  const { chore, merge, checkPr, ok, old, link } = W;
  const rel = FILES.strategy.rel;
  const from = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the first-yes asks came from'], SUP).split('\n')[0].trim();
  let n = 0;
  const askS = (slug, more, { question, cls = 'strategy-change', links = true } = {}) => W.run(old, ['ask', '--question', question ?? `Add this North star to the strategy (${++n})?`, '--class', cls, '--reasons', 'owner-only', '--stake', '2', '--urgency', '1', '--new-because', 'the test asks again', '--from', from, ...(links ? ['--links', JSON.stringify([link('strategy', `chore-${slug}`)])] : []), ...more], SUP);
  const said = (r) => ({ status: r.status, text: `${r.out}\n${r.err}` });
  try {
    const sha = chore('ns', (w) => write(path.join(w, rel), '# Strategy\n\nNorth star N1: revenue grows.\n'));
    // no recommendation: refused, naming the flag, whatever the choices say; a choice that reads as a
    // yes to the draft is never taken as one (its context may narrow it: "as drafted" names no draft)
    const bare = askS('ns', []);
    refused(said(bare), /a strategy-change question needs --recommendation: merge --approved .* only when it is the question's recommendation.*--kind clarification/, 'FY1 no recommendation, no choices: refused, offering a clarification');
    for (const [more, why] of [[['--options', 'Yes, add as drafted', 'Edit'], 'one whole-draft yes'], [['--options', 'Yes, add as drafted', 'Edit', '--context', 'Yes adds only the North star; the Values stay out.'], 'a context that narrows it'], [['--options', 'Yes', 'No, adopt the draft'], 'a bare Yes']]) {
      const x = askS('ns', more);
      refused(said(x), /a strategy-change question needs --recommendation: .*Give --recommendation "<the choice you recommend>", the one whose pick approves what the question and its context say it does/, `FY1 ${why}: refused`);
      assert.doesNotMatch(x.err, /is taken as it/, `FY1 ${why}: never taken`);
    }
    // the same in a class that pins no draft
    refused(said(askS('ns', ['--options', 'Yes', 'No'], { cls: 'governance-edit', links: false, question: 'Adopt new kit releases without asking?' })), /a governance-edit question needs --recommendation/, 'FY1 governance-edit: refused');
    // merge-chore (a chore changing a file outside project/) and goal-change are in the list too
    const mc = chore('ci', (w) => write(path.join(w, '.github/workflows/extra.yml'), 'name: extra\n'));
    assert.ok(mc);
    refused(said(askS('ci', ['--options', 'Yes', 'No', '--approves', 'chore-ci'], { cls: 'merge-chore', links: false, question: 'Land the extra workflow?' })), /a merge-chore question needs --recommendation/, 'FY1 merge-chore: refused');
    const goal = W.goal('Checkout works', 5);
    refused(said(askS('ns', ['--options', 'Yes', 'No', '--goal', goal, '--change', JSON.stringify({ priority: 9 })], { cls: 'goal-change', links: false, question: 'Move the checkout goal to 9?' })), /a goal-change question needs --recommendation/, 'FY1 goal-change: refused');
    // a clarification gathers the owner's words, approving nothing: no recommendation needed
    const clar = askS('ns', ['--kind', 'clarification']);
    assert.equal(clar.status, 0, `FY1 a clarification needs none\n${clar.err}`);
    // given, it must be one of the choices: else every pick approves nothing and the owner is asked again
    refused(said(askS('ns', ['--options', 'Yes, add as drafted', 'Edit', '--recommendation', 'Adopt it'])), /--recommendation "Adopt it" is none of the choices/, 'FY1 a recommendation no choice matches: refused');
    // given: the owner's pick of it is the one answer the merge needs
    const r = askS('ns', ['--options', 'Yes, add as drafted', 'Edit', '--recommendation', 'Yes, add as drafted']);
    assert.equal(r.status, 0, r.err);
    const qid = r.out.trim();
    assert.equal(json(ok(old, ['questions', '--id', qid, '--json']))[0].recommendation, 'Yes, add as drafted', 'FY1 the given recommendation');
    ok(old, ['answer', qid, '--choice', 'Yes, add as drafted']);
    const m = merge('ns', qid);
    assert.equal(m.status, 0, `FY1 the first Yes lands the draft\n${m.text}`);
    assert.equal(checkPr('chore-ns', sha, qid).status, 0, 'FY1 and check-pr passes it');
  } finally { W.done(); }
});

test('an older question asked with no recommendation approves nothing, and asking it again says so, never to cite it', () => {
  const W = world('wa-legacy-yes');
  const { chore, merge, checkPr, ok, old, g, supLine } = W;
  const rel = FILES.strategy.rel;
  let n = 0;
  // a question as an older kit let it be asked: choices, no recommendation, the draft pinned
  const legacy = (slug, { options = ['Yes, add as drafted', 'Edit'], cls = 'strategy-change', question, links = true, reasons = ['owner-only'] } = {}) => {
    // (options: the old question's choices)
    const id = `q-20261203-2126${47100 + ++n}-supervisor`;
    const ref = g(['rev-parse', `chore-${slug}`], old);
    supLine({ id, type: 'question', op: 'new', kind: 'owner-decision', class: cls, reasons, why_asked: { reasons }, question: question ?? `Add this North star and Values to the strategy (${n})? Yes adds them as drafted; Edit with your changes.`, options, ...(links ? { links: [{ title: 'The strategy', path: rel, ref, blob: g(['rev-parse', `${ref}:${rel}`], old) }] } : {}) });
    return id;
  };
  const askAgain = (text, cls, more = [], { because = true } = {}) => W.run(old, ['ask', '--question', text, '--options', 'Yes, add as drafted', 'Edit', '--recommendation', 'Yes, add as drafted', '--class', cls, '--reasons', 'owner-only', '--stake', '2', '--urgency', '1', ...(because ? ['--new-because', 'the test asks again'] : []), '--from', ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', text], SUP).split('\n')[0].trim(), ...more], SUP);
  const said = (r) => ({ status: r.status, text: `${r.out}\n${r.err}` });
  try {
    ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'the supervisor\'s log starts'], SUP);
    const sha = chore('ns', (w) => write(path.join(w, rel), '# Strategy\n\nNorth star N1: revenue grows.\n'));
    // the owner's "Yes, add as drafted" on it: no draft lands (its question may have said which draft)
    const text = 'Add this North star and Values to the strategy (1)? Yes adds them as drafted; Edit with your changes.';
    const yes = legacy('ns');
    ok(old, ['answer', yes, '--choice', 'Yes, add as drafted']);
    refused(merge('ns', yes), /not its recommendation \(it has none\)/, 'FY2 an older Yes lands nothing at merge');
    refused(checkPr('chore-ns', sha, yes), /not its recommendation \(it has none\)/, 'FY2 nor at check-pr');
    // a different decision about the same file gets no "asks again only for that reason"
    const other = askAgain('Add this new refusal R4 to the strategy? Yes adds it as drafted; Edit with your changes.', 'strategy-change', ['--links', JSON.stringify([W.link('strategy', 'chore-ns')])], { because: false });
    assert.equal(other.status, 0, other.err);
    assert.match(other.err, new RegExp(`the owner answered a similar question before: ${yes}`), `FY3 a different decision, worded alike: the old one is named\n${other.err}`);
    assert.doesNotMatch(other.err, /asks again only for that reason/, `FY3 a different decision: no such warning\n${other.err}`);
    // asked again, with no --new-because: the old yes settles nothing, so ask lets it through, saying it
    // asks again only for that reason, and never to cite the old yes; the owner's pick then lands
    const again = askAgain(text, 'strategy-change', ['--links', JSON.stringify([W.link('strategy', 'chore-ns')])], { because: false });
    assert.equal(again.status, 0, `FY2 asked again with no --new-because: not refused as decided\n${again.err}`);
    assert.doesNotMatch(again.err, /the owner already decided this/, 'FY2 never refused as decided');
    assert.match(again.err, new RegExp(`the owner answered a similar question before: ${yes} .*this question asks again only for that reason, so tell the owner so`), `FY3 the warning names the reason\n${again.err}`);
    assert.doesNotMatch(again.err, /don't ask again|withdraw this and cite it \(merge --approved/, 'FY3 never says to cite the old yes');
    ok(old, ['answer', again.out.trim(), '--choice', 'Yes, add as drafted']);
    const landed = merge('ns', again.out.trim());
    assert.equal(landed.status, 0, `FY2 the owner's pick of the new recommendation lands the draft\n${landed.text}`);
    // once asked again, the old yes is replaced: a further ask names no "asks again only for that reason" for it
    const third = askAgain(text, 'strategy-change', ['--links', JSON.stringify([W.link('strategy', 'chore-ns')])]);
    assert.doesNotMatch(third.err, new RegExp(`${yes} .*asks again only for that reason`), `FY3 a replaced old yes: no such warning\n${third.err}`);
    // after an Edit, the owner decided: asked again with no --new-because, it is refused as decided
    const edited = legacy('ns', { question: 'Add the Values section to the strategy as drafted?' });
    ok(old, ['answer', edited, '--choice', 'Edit']);
    refused(said(askAgain('Add the Values section to the strategy as drafted?', 'strategy-change', ['--links', JSON.stringify([W.link('strategy', 'chore-ns')])], { because: false })), new RegExp(`the owner already decided this: ${edited}`), 'FY2 an Edit still settles it');
    // only a plain pick of the only yes settles nothing: a note, the owner's own words, a Yes that keeps
    // the current text, or a one-way door's yes is the owner's decision, as on main
    const linkNs = ['--links', JSON.stringify([W.link('strategy', 'chore-ns')])];
    for (const [t, opts, answer, why, more = {}] of [
      ['Add the Principles section to the strategy as drafted?', ['Yes, add as drafted', 'Edit'], ['but drop V9', '--choice', 'Yes, add as drafted'], 'P1 a pick with a note'],
      ['Add the Beliefs section to the strategy as drafted?', ['Yes, add as drafted', 'Edit'], ['Yes, only the North star, not the Values'], 'P2 the owner\'s own words'],
      ['Replace the Mission section of the strategy with the draft?', ['Yes, keep the current one', 'No, adopt the draft'], ['--choice', 'Yes, keep the current one'], 'P3 a Yes that keeps the current text'],
      ['Add the Tenets section to the strategy as drafted?', ['Yes, add as drafted', 'Edit'], ['Yes, add as drafted — except V9'], 'P4 a typed yes with words after it'],
      ['Add the Commitments section to the strategy as drafted?', ['Yes, add as drafted', 'Edit'], ['--choice', 'Yes, add as drafted'], 'a one-way door\'s plain yes', { reasons: ['owner-only', 'one-way-door'] }],
    ]) {
      const q = legacy('ns', { question: t, options: opts, ...more });
      ok(old, ['answer', q, ...answer]);
      refused(said(askAgain(t, 'strategy-change', linkNs, { because: false })), new RegExp(`the owner already decided this: ${q}`), `FY2 ${why}: still decided`);
    }
    // a plain yes asked again with --new-because keeps it: the owner reads why first
    const t5 = 'Add the Pillars section to the strategy as drafted?';
    const yes5 = legacy('ns', { question: t5 });
    ok(old, ['answer', yes5, '--choice', 'Yes, add as drafted']);
    const re5 = askAgain(t5, 'strategy-change', linkNs);
    assert.equal(re5.status, 0, re5.err);
    assert.doesNotMatch(re5.err, /--new-because is for asking again a decision the owner made; nothing they answered is that decision/, 'FY2 --new-because kept for an old plain yes');
    assert.equal(json(ok(old, ['questions', '--id', re5.out.trim(), '--json']))[0].new_because, 'the test asks again', 'FY2 --new-because recorded');
    // only after a yes: after an Edit, the owner's answer is the reason to ask again
    for (const [pick, says, word] of [['Yes, add as drafted', true, 'shorter'], ['Edit', false, 'longer'], ['Yes, but shorter', false, 'plainer']]) {
      const t = `Adopt the review checklist's ${word} wording for the release gate?`;
      const g0 = legacy('ns', { cls: 'governance-edit', question: t, links: false, options: [pick === 'Yes, but shorter' ? pick : 'Yes, add as drafted', 'Edit'] });
      ok(old, ['answer', g0, '--choice', pick]);
      const r = askAgain(t, 'governance-edit');
      assert.match(r.err, new RegExp(`the owner answered a similar question before: ${g0}`), `FY3 after "${pick}": the earlier question is named\n${r.err}`);
      (says ? assert.match : assert.doesNotMatch)(r.err, new RegExp(`${g0} .*this question asks again only for that reason`), `FY3 after "${pick}": the warning ${says ? 'says' : 'never says'} it asks again only for that reason\n${r.err}`);
    }
  } finally { W.done(); }
});
