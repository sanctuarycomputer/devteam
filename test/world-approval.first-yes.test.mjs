// The owner approves each version of the strategy, project/self.md and project/exterior.md (kit-138).
// This part (PR #972): the owner's first yes approves, so nothing forces the same question twice. ask
// refuses an owner-decision with no --recommendation in a class whose answer --approved takes only as
// recommended, and never picks one itself ("as drafted" doesn't say which draft: the question may);
// an older question asked with none stays decided, and its refusal points at --new-because, never at
// --approved (its answer approves nothing at merge).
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

test('an older question asked with no recommendation stays decided; its refusal points at --new-because, never at --approved', () => {
  const W = world('wa-legacy-yes');
  const { chore, merge, checkPr, ok, old, g, supLine } = W;
  const rel = FILES.strategy.rel;
  let n = 0;
  // a question as an older kit let it be asked: choices, no recommendation, the draft pinned
  const legacy = (slug, { options = ['Yes, add as drafted', 'Edit'], cls = 'strategy-change', question, links = true, reasons = ['owner-only'] } = {}) => {
    const id = `q-20261203-2126${47100 + ++n}-supervisor`;
    const ref = g(['rev-parse', `chore-${slug}`], old);
    supLine({ id, type: 'question', op: 'new', kind: 'owner-decision', class: cls, reasons, why_asked: { reasons }, question: question ?? `Add this North star and Values to the strategy (${n})? Yes adds them as drafted; Edit with your changes.`, options, ...(links ? { links: [{ title: 'The strategy', path: rel, ref, blob: g(['rev-parse', `${ref}:${rel}`], old) }] } : {}) });
    return id;
  };
  const askAgain = (text, cls, more = [], { because = true } = {}) => W.run(old, ['ask', '--question', text, '--options', 'Yes, add as drafted', 'Edit', '--recommendation', 'Yes, add as drafted', '--class', cls, '--reasons', 'owner-only', '--stake', '2', '--urgency', '1', ...(because ? ['--new-because', 'the owner meant yes: they answered "Yes, add as drafted"'] : []), '--from', ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', text], SUP).split('\n')[0].trim(), ...more], SUP);
  const said = (r) => ({ status: r.status, text: `${r.out}\n${r.err}` });
  const decided = (r, q, why) => {
    refused(said(r), new RegExp(`the owner already decided this: ${q}`), `FY2 ${why}: refused as decided`);
    assert.match(r.err, /that answer approves nothing at merge: it was asked with no recommendation.*ask again with --new-because "<why>", quoting their answer/, `FY2 ${why}: the refusal points at --new-because\n${r.err}`);
    assert.doesNotMatch(r.err, /--approved/, `FY2 ${why}: never at --approved, which merge refuses\n${r.err}`);
  };
  try {
    ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'the supervisor\'s log starts'], SUP);
    const sha = chore('ns', (w) => write(path.join(w, rel), '# Strategy\n\nNorth star N1: revenue grows.\n'));
    const linkNs = ['--links', JSON.stringify([W.link('strategy', 'chore-ns')])];
    // the owner's "Yes, add as drafted" on it: no draft lands (its question may have said which draft)
    const text = 'Add this North star and Values to the strategy (1)? Yes adds them as drafted; Edit with your changes.';
    const yes = legacy('ns');
    ok(old, ['answer', yes, '--choice', 'Yes, add as drafted']);
    refused(merge('ns', yes), /not its recommendation \(it has none\)/, 'FY2 an older Yes lands nothing at merge');
    refused(checkPr('chore-ns', sha, yes), /not its recommendation \(it has none\)/, 'FY2 nor at check-pr');
    // a different decision about the same file: the old one is named, never as one to cite
    const other = askAgain('Add this new refusal R4 to the strategy? Yes adds it as drafted; Edit with your changes.', 'strategy-change', linkNs, { because: false });
    assert.equal(other.status, 0, other.err);
    assert.match(other.err, new RegExp(`the owner answered a similar question before: ${yes} .*It was asked with no recommendation, so it approves nothing at merge`), `FY3 a different decision, worded alike: the old one is named\n${other.err}`);
    assert.doesNotMatch(other.err, /--approved/, `FY3 never says to cite it\n${other.err}`);
    // the same decision with no --new-because: still decided, the refusal says why and points at --new-because
    decided(askAgain(text, 'strategy-change', linkNs, { because: false }), yes, 'the same decision');
    // with --new-because: accepted and recorded, and the owner's pick of the recommendation lands
    const again = askAgain(text, 'strategy-change', linkNs);
    assert.equal(again.status, 0, `FY2 asked again with --new-because\n${again.err}`);
    assert.doesNotMatch(again.err, /nothing they answered is that decision/, 'FY2 --new-because kept');
    assert.match(json(ok(old, ['questions', '--id', again.out.trim(), '--json']))[0].new_because, /the owner meant yes/, 'FY2 --new-because recorded');
    ok(old, ['answer', again.out.trim(), '--choice', 'Yes, add as drafted']);
    const landed = merge('ns', again.out.trim());
    assert.equal(landed.status, 0, `FY2 the owner's pick of the new recommendation lands the draft\n${landed.text}`);
    // every other answer stays decided as well: an Edit, a chat relay of a narrowed yes, a pick with
    // the owner's edited draft attached, a bare Yes to keeping things as they are
    // the edited draft, dropped on the card: a file in a dropped-files folder
    const uploads = path.join(path.dirname(old), 'uploads');
    const drop = path.join(uploads, '2026-12-05-0123456789abcdef01234567', 'draft.md');
    write(drop, '# Strategy\n\nNorth star N1 only.\n');
    const dropEnv = { DEVTEAM_GATEWAY: '1', DEVTEAM_UPLOADS_DIR: uploads };
    for (const [t, opts, answer, why, more = {}, by] of [
      ['Add the Values section to the strategy as drafted?', ['Yes, add as drafted', 'Edit'], ['--choice', 'Edit'], 'an Edit'],
      ['Add the Principles section to the strategy as drafted?', ['Yes, add as drafted', 'Edit'], ['Yes, add as drafted', '--from-chat', '--said', 'yes but drop V9'], 'Q1 a chat relay', {}, SUP],
      ['Add the Beliefs section to the strategy as drafted?', ['Yes, add as drafted', 'Edit'], ['--choice', 'Yes, add as drafted', '--files', JSON.stringify([{ name: 'draft.md', path: drop, bytes: 1 }])], 'Q2 a pick with files', {}, dropEnv],
      ['Keep asking the owner before adopting each kit release?', ['Yes', 'No'], ['--choice', 'Yes'], 'R1 a bare Yes to keep as is', { cls: 'governance-edit', links: false }],
    ]) {
      const q = legacy('ns', { question: t, options: opts, ...more });
      const a = W.run(old, ['answer', q, ...answer], by);
      assert.equal(a.status, 0, `FY2 ${why}: answered\n${a.err}`);
      decided(askAgain(t, more.cls ?? 'strategy-change', more.links === false ? [] : linkNs, { because: false }), q, why);
    }
  } finally { W.done(); }
});
