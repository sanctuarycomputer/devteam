// The owner approves each version of the strategy, project/self.md and project/exterior.md (kit-138).
// This part: the owner's first Yes approves the draft (PR #972): ask takes a world file's question's one
// approving "Yes…" choice as its recommendation or refuses, and an answer from before that rule lands
// its pinned draft unchanged while it is the owner's latest word, and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { setup } from './lib/kit-1204-world-approval.mjs';

const { P, FILES, refused, re, world, json, write, SUP } = await setup();

// The owner's first Yes approves the draft (no forced re-ask): ask gives a world file's question the
// one "Yes…" choice as its recommendation, or refuses naming --recommendation; an answer given before
// that rule (a "Yes…" pick on a question with none) lands its pinned draft unchanged, and nothing else.
test('a governance question\'s first Yes approves its draft: ask takes the Yes choice as the recommendation, or refuses', () => {
  const W = world('wa-first-yes');
  const { chore, merge, checkPr, ok, old, g, link } = W;
  const rel = FILES.strategy.rel;
  const from = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the first-yes asks came from'], SUP).split('\n')[0].trim();
  let n = 0;
  const askS = (slug, more) => W.run(old, ['ask', '--question', `Add this North star to the strategy (${++n})?`, '--class', 'strategy-change', '--reasons', 'owner-only', '--stake', '2', '--urgency', '1', '--new-because', 'the test asks again', '--from', from, '--links', JSON.stringify([link('strategy', `chore-${slug}`)]), ...more], SUP);
  try {
    const sha = chore('ns', (w) => write(path.join(w, rel), '# Strategy\n\nNorth star N1: revenue grows.\n'));
    // no choices, no recommendation: refused, naming the flag
    const bare = askS('ns', []);
    refused({ status: bare.status, text: `${bare.out}\n${bare.err}` }, /a strategy-change question needs --recommendation: merge --approved .* only when it is the question's recommendation/, 'FY1 no recommendation, no choices: refused');
    // two choices that say yes: refused, naming them
    const two = askS('ns', ['--options', 'Yes, add as drafted', 'Yes, but shorter']);
    refused({ status: two.status, text: `${two.out}\n${two.err}` }, /each say yes; say which with --recommendation/, 'FY1 two yes choices: refused');
    // the one Yes choice is taken as the recommendation, and said
    const r = askS('ns', ['--options', 'Yes, add as drafted', 'Edit']);
    assert.equal(r.status, 0, r.err);
    assert.match(r.err, /no --recommendation, so "Yes, add as drafted" is taken as it/, 'FY1 said on stderr');
    const qid = r.out.trim();
    assert.equal(json(ok(old, ['questions', '--id', qid, '--json']))[0].recommendation, 'Yes, add as drafted', 'FY1 the Yes choice is the recommendation');
    // the owner's pick of it is the one answer the merge needs
    ok(old, ['answer', qid, '--choice', 'Yes, add as drafted']);
    const m = merge('ns', qid);
    assert.equal(m.status, 0, `FY1 the first Yes lands the draft\n${m.text}`);
    assert.equal(checkPr('chore-ns', sha, qid).status, 0, 'FY1 and check-pr passes it');
    // a given recommendation is kept as given
    const given = askS('ns', ['--options', 'Yes, add as drafted', 'Edit', '--recommendation', 'Edit']);
    assert.equal(given.status, 0, given.err);
    assert.equal(json(ok(old, ['questions', '--id', given.out.trim(), '--json']))[0].recommendation, 'Edit', 'FY1 a given recommendation stays');
  } finally { W.done(); }
});

test('an answer from before: a "Yes…" pick on a strategy question with no recommendation approves its pinned draft unchanged, never a changed one', () => {
  const W = world('wa-legacy-yes');
  const { chore, merge, checkPr, ok, old, g, supLine } = W;
  const rel = FILES.strategy.rel;
  let n = 0;
  // a question as an older kit let it be asked: choices, no recommendation, the draft pinned
  const legacy = (slug, { options = ['Yes, add as drafted', 'Edit'], cls = 'strategy-change' } = {}) => {
    const id = `q-20261203-21264717${++n}-supervisor`;
    const ref = g(['rev-parse', `chore-${slug}`], old);
    supLine({ id, type: 'question', op: 'new', kind: 'owner-decision', class: cls, reasons: ['owner-only'], question: `Add this North star and Values to the strategy (${n})? Yes adds them as drafted; Edit with your changes.`, options, links: [{ title: 'The strategy', path: rel, ref, blob: g(['rev-parse', `${ref}:${rel}`], old) }] });
    return id;
  };
  try {
    // the supervisor's log file, which the hand-written lines go to
    ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'the supervisor\'s log starts'], SUP);
    const sha = chore('ns', (w) => write(path.join(w, rel), '# Strategy\n\nNorth star N1: revenue grows.\n'));
    // the owner's own pick of its one Yes: it lands that very draft
    const yes = legacy('ns');
    ok(old, ['answer', yes, '--choice', 'Yes, add as drafted']);
    const m = merge('ns', yes);
    assert.equal(m.status, 0, `FY2 the earlier Yes lands its unchanged draft\n${m.text}`);
    assert.match(m.text, new RegExp(`${yes} carries no recommendation .* it approves that draft`), 'FY2 said why');
    assert.equal(checkPr('chore-ns', sha, yes).status, 0, 'FY2 check-pr passes it too');
    // asked again about the same: ask says to cite the earlier Yes instead
    const again = W.run(old, ['ask', '--question', 'Add this North star and Values to the strategy (1)? Yes adds them as drafted; Edit with your changes.', '--options', 'Yes, add as drafted', 'Edit', '--class', 'strategy-change', '--reasons', 'owner-only', '--stake', '2', '--urgency', '1', '--new-because', 'the test asks again', '--from', ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'again'], SUP).split('\n')[0].trim(), '--links', JSON.stringify([W.link('strategy', 'chore-ns')])], SUP);
    assert.match(again.err, new RegExp(`${yes} .*It carries no recommendation, but the owner's pick of its one yes approves the draft it linked: if that draft is what lands, byte for byte, don't ask again`), `FY3 the warning names the case\n${again.err}`);
    // a Yes with words beside it, or the other choice, approves nothing
    const noted = legacy('ns');
    ok(old, ['answer', noted, 'but shorter', '--choice', 'Yes, add as drafted']);
    refused(merge('ns', noted), /not its recommendation \(it has none\)/, 'FY2 a Yes with a note is not a plain yes');
    const edit = legacy('ns');
    ok(old, ['answer', edit, '--choice', 'Edit']);
    refused(merge('ns', edit), /not its recommendation \(it has none\)/, 'FY2 Edit approves nothing');
    // another class of no recommendation (not a pinned draft) is not carried
    const gov = legacy('ns', { cls: 'governance-edit' });
    ok(old, ['answer', gov, '--choice', 'Yes, add as drafted']);
    refused(merge('ns', gov), /not its recommendation \(it has none\)/, 'FY2 only a world file\'s pinned draft');
    // the draft changed since it was asked (a one-line provenance note): no longer approved
    const before = legacy('ns');
    ok(old, ['answer', before, '--choice', 'Yes, add as drafted']);
    const changed = chore('ns', (w) => write(path.join(w, rel), '# Strategy\n\nNorth star N1: revenue grows.\n\n_Confirmed by the owner._\n'), { amend: true });
    refused(merge('ns', before), /not its recommendation \(it has none\)/, 'FY2 a changed draft is not approved');
    refused(checkPr('chore-ns', changed, before), /not its recommendation \(it has none\)/, 'FY2 nor at check-pr');
  } finally { W.done(); }
});

