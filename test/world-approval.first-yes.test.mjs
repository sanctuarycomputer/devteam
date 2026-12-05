// The owner approves each version of the strategy, project/self.md and project/exterior.md (kit-138).
// This part: the owner's first Yes approves the draft (PR #972): ask takes a world file's question's one
// approving "Yes…" choice as its recommendation or refuses, and an answer from before that rule lands
// its pinned draft unchanged while it is the owner's latest word, and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { setup } from './lib/kit-1204-world-approval.mjs';

const { P, FILES, refused, re, world, json, write, SUP } = await setup();

// labels that start with yes but say more than a yes to the whole draft: each declines, narrows or puts
// it off in words no list of words to refuse would hold, so none is ever a yes to the draft
// a plain "Yes" choice whose detail or effect, shown beside it, narrows the draft
const NARROWED = [[{ label: 'Yes, add as drafted', detail: 'adds only the North star; the Values stay out' }, 'a detail that narrows'], [{ label: 'Yes, add as drafted', effect: 'users see the North star only' }, 'an effect that narrows'], [{ label: 'Yes, add as drafted', detail: 'adds it as drafted, next week' }, 'a detail that puts it off']];
// a bare Yes answers the question as worded: here it keeps the current strategy, not the draft
const INVERTED = 'Keep the current strategy rather than the linked draft?';
// "this version", "it" and "them" take their meaning from the question too: here this version is main's
const INVERTED_VERSION = 'Keep this version of the strategy (main\'s) rather than the linked draft?';
const QUALIFIED = ['Yes, use the current strategy', 'Yes, take the old version', 'Yes, adopt the North star, reject the Values', 'Yes, add the North star', 'Yes, add as a trial', 'Yes, merge it next week'];

// The owner's first Yes approves the draft (no forced re-ask): ask gives a world file's question the
// one "Yes…" choice as its recommendation, or refuses naming --recommendation; an answer given before
// that rule (a "Yes…" pick on a question with none) lands its pinned draft unchanged, and nothing else.
test('a governance question\'s first Yes approves its draft: ask takes the Yes choice as the recommendation, or refuses', () => {
  const W = world('wa-first-yes');
  const { chore, merge, checkPr, ok, old, g, link } = W;
  const rel = FILES.strategy.rel;
  const from = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the first-yes asks came from'], SUP).split('\n')[0].trim();
  let n = 0;
  const askS = (slug, more, question) => W.run(old, ['ask', '--question', question ?? `Add this North star to the strategy (${++n})?`, '--class', 'strategy-change', '--reasons', 'owner-only', '--stake', '2', '--urgency', '1', '--new-because', 'the test asks again', '--from', from, '--links', JSON.stringify([link('strategy', `chore-${slug}`)]), ...more], SUP);
  try {
    const sha = chore('ns', (w) => write(path.join(w, rel), '# Strategy\n\nNorth star N1: revenue grows.\n'));
    // no choices, no recommendation: refused, naming the flag
    const bare = askS('ns', []);
    refused({ status: bare.status, text: `${bare.out}\n${bare.err}` }, /a strategy-change question needs --recommendation: merge --approved .* only when it is the question's recommendation/, 'FY1 no recommendation, no choices: refused');
    // two choices that say yes: refused, naming them
    const two = askS('ns', ['--options', 'Yes, add as drafted', 'Yes, but shorter']);
    refused({ status: two.status, text: `${two.out}\n${two.err}` }, /each start with yes; say which with --recommendation/, 'FY1 two yes choices: refused');
    // a "Yes" that keeps what is there, or approves only part of the draft, is no yes to the draft: refused, naming the flag
    for (const [opts, why] of [[['Yes, keep the current strategy', 'Adopt the draft'], 'keep'], [['Yes, but only the North star', 'Both as drafted', 'Neither'], 'but only'], [['Yes, add as drafted', 'Yes, keep the current strategy'], 'a plain yes beside a qualified one'], ...QUALIFIED.map((l) => [[l, 'Edit'], l])]) {
      const x = askS('ns', ['--options', ...opts]);
      refused({ status: x.status, text: `${x.out}\n${x.err}` }, /needs --recommendation: .*say which with --recommendation|needs --recommendation: .*Give --recommendation/, `FY1 ${why}: refused`);
      assert.doesNotMatch(x.err, /is taken as it/, `FY1 ${why}: never taken as the recommendation`);
    }
    // a Yes choice whose detail or effect narrows the draft: refused, never taken
    for (const [c, why] of NARROWED) {
      const x = askS('ns', ['--choices', JSON.stringify([c, { label: 'Edit' }])]);
      refused({ status: x.status, text: `${x.out}\n${x.err}` }, /its detail or effect says more than a yes to the whole draft/, `FY1 ${why}: refused`);
      assert.doesNotMatch(x.err, /is taken as it/, `FY1 ${why}: never taken`);
    }
    const restated = askS('ns', ['--choices', JSON.stringify([{ label: 'Yes, add as drafted', detail: 'Adds the draft as drafted.' }, { label: 'Edit' }])]);
    // a bare Yes, or a verb with no object, names no act on the draft: refused, never taken; the
    // inverted question (Yes keeps the current strategy) and a context that narrows the Yes among them
    for (const [opts, more, question, why] of [[['Yes', 'No, adopt the draft'], [], INVERTED, 'the inverted question'], [['Yes', 'Edit'], ['--context', 'Yes adds only the North star; the Values stay out.'], undefined, 'a context that narrows'], [['Yes, add', 'Edit'], [], undefined, 'a verb with no object'], [['Yes, add it', 'Edit'], [], undefined, 'a pronoun alone'], [['Yes, approve this version', 'No, adopt the draft'], [], INVERTED_VERSION, 'the inverted "this version" question'], [['Yes, land this version', 'Edit'], [], undefined, '"this version"'], [['Yes, add them as drafted', 'Edit'], [], undefined, '"them" as drafted'], [['Yes, land it as drafted', 'Edit'], [], undefined, '"it" as drafted']]) {
      const x = askS('ns', ['--options', ...opts, ...more], question);
      refused({ status: x.status, text: `${x.out}\n${x.err}` }, /needs --recommendation/, `FY1 ${why}: refused`);
      assert.doesNotMatch(x.err, /is taken as it/, `FY1 ${why}: never taken`);
    }
    assert.equal(restated.status, 0, `FY1 a detail that only restates the whole draft: taken\n${restated.err}`);
    // the closed list's other forms are taken too
    for (const l of ['Yes, merge the draft as drafted', 'Yes, land as drafted', 'Yes — adopt the draft']) {
      const x = askS('ns', ['--options', l, 'Edit']);
      assert.equal(x.status, 0, `FY1 "${l}" is a yes to the whole draft\n${x.err}`);
      assert.match(x.err, new RegExp(`no --recommendation, so "${re(l)}" is taken as it`), `FY1 "${l}" taken`);
    }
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
  const legacy = (slug, { options = ['Yes, add as drafted', 'Edit'], choices, cls = 'strategy-change', question } = {}) => {
    const id = `q-20261203-2126${47100 + ++n}-supervisor`;
    const ref = g(['rev-parse', `chore-${slug}`], old);
    supLine({ id, type: 'question', op: 'new', kind: 'owner-decision', class: cls, reasons: ['owner-only'], question: question ?? `Add this North star and Values to the strategy (${n})? Yes adds them as drafted; Edit with your changes.`, ...(choices ? { choices } : { options }), links: [{ title: 'The strategy', path: rel, ref, blob: g(['rev-parse', `${ref}:${rel}`], old) }] });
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
    // a "Yes" that declines the draft, or takes only part of it, approves nothing
    for (const [opts, pick] of [[['Yes, keep the current strategy', 'Adopt the draft'], 'Yes, keep the current strategy'], [['Yes, but only the North star', 'Both as drafted', 'Neither'], 'Yes, but only the North star'], ...QUALIFIED.map((l) => [[l, 'Edit'], l])]) {
      const q = legacy('ns', { options: opts });
      ok(old, ['answer', q, '--choice', pick]);
      refused(merge('ns', q), /not its recommendation \(it has none\)/, `FY2 "${pick}" approves nothing`);
    }
    // a plain "Yes" whose detail or effect narrows the draft approves nothing; one whose detail only restates it does
    for (const [c, why] of NARROWED) {
      const q = legacy('ns', { choices: [c, { label: 'Edit' }] });
      ok(old, ['answer', q, '--choice', c.label]);
      refused(merge('ns', q), /not its recommendation \(it has none\)/, `FY2 ${why}: approves nothing`);
    }
    // the inverted question's bare Yes keeps the current strategy: it lands no draft
    const inverted = legacy('ns', { options: ['Yes', 'No, adopt the draft'], question: INVERTED });
    ok(old, ['answer', inverted, '--choice', 'Yes']);
    refused(merge('ns', inverted), /not its recommendation \(it has none\)/, 'FY2 the inverted question\'s bare Yes approves nothing');
    // nor "this version" on a question where it is main's, nor "them", which the question may narrow
    for (const [opts, pick, question] of [[['Yes, approve this version', 'No, adopt the draft'], 'Yes, approve this version', INVERTED_VERSION], [['Yes, add them as drafted', 'Edit'], 'Yes, add them as drafted', 'Add the two Values (not the North star) to the strategy?']]) {
      const q = legacy('ns', { options: opts, question });
      ok(old, ['answer', q, '--choice', pick]);
      refused(merge('ns', q), /not its recommendation \(it has none\)/, `FY2 "${pick}" approves nothing`);
    }
    const whole = legacy('ns', { choices: [{ label: 'Yes, add as drafted', detail: 'Adds the draft as drafted.' }, { label: 'Edit' }] });
    ok(old, ['answer', whole, '--choice', 'Yes, add as drafted']);
    assert.equal(merge('ns', whole).status, 0, 'FY2 a detail that only restates the whole draft: it lands');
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
    // asked again after a recommendation-less answer in a class the kit can't carry: the warning says the
    // question asks again only for that reason after a yes, never after an Edit (then the Edit is the reason)
    const govAsk = (text) => W.run(old, ['ask', '--question', text, '--options', 'Yes, adopt it', 'Edit', '--recommendation', 'Yes, adopt it', '--class', 'governance-edit', '--reasons', 'owner-only', '--stake', '2', '--urgency', '1', '--new-because', 'the test asks again', '--from', ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', text], SUP).split('\n')[0].trim()], SUP);
    for (const [pick, says] of [['Yes, add as drafted', true], ['Edit', false]]) {
      const text = `Adopt the review checklist's ${says ? 'shorter' : 'longer'} wording for the release gate?`;
      const g0 = legacy('ns', { cls: 'governance-edit', question: text });
      ok(old, ['answer', g0, '--choice', pick]);
      const r = govAsk(text);
      assert.match(r.err, new RegExp(`the owner answered a similar question before: ${g0}`), `FY3 after "${pick}": the earlier question is named\n${r.err}`);
      (says ? assert.match : assert.doesNotMatch)(r.err, new RegExp(`${g0} .*this question asks again only for that reason`), `FY3 after "${pick}": the warning ${says ? 'says' : 'never says'} it asks again only for that reason\n${r.err}`);
    }
  } finally { W.done(); }
});

test('an answer from before stops approving: from chat, once a later question asks about the file, and when main already has the draft', () => {
  const W = world('wa-legacy-void');
  const { chore, merge, ok, old, g, supLine, onMain, run } = W;
  const rel = FILES.strategy.rel;
  const T = '# Strategy\n\nNorth star N1: revenue grows.\n';
  let n = 0;
  const legacy = (slug) => {
    const id = `q-20261203-2126${48100 + ++n}-supervisor`;
    const ref = g(['rev-parse', `chore-${slug}`], old);
    supLine({ id, type: 'question', op: 'new', kind: 'owner-decision', class: 'strategy-change', reasons: ['owner-only'], question: `Add this North star to the strategy (${n})?`, options: ['Yes, add as drafted', 'Edit'], links: [{ title: 'The strategy', path: rel, ref, blob: g(['rev-parse', `${ref}:${rel}`], old) }] });
    return id;
  };
  try {
    ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'the supervisor\'s log starts'], SUP);
    chore('ns', (w) => write(path.join(w, rel), T));
    // the owner's word is when they answered: a question asked before the earlier Yes but answered after it is later
    const askAgain = (detail) => { const x = run(old, ['ask', '--question', `Land the North star as in [[draft]]? (${detail})`, '--options', 'Yes, land it as drafted', 'Edit', '--recommendation', 'Yes, land it as drafted', '--class', 'strategy-change', '--reasons', 'owner-only', '--stake', '2', '--urgency', '1', '--new-because', 'the merge needed it', '--from', ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', detail], SUP).split('\n')[0].trim(), '--links', JSON.stringify([{ name: 'draft', title: 'The strategy', path: rel, ref: 'chore-ns' }])], SUP); assert.equal(x.status, 0, x.err); return x.out.trim(); };
    const early = askAgain('asked first');
    const yesAfter = legacy('ns');
    ok(old, ['answer', yesAfter, '--choice', 'Yes, add as drafted']);
    assert.equal(merge('ns', yesAfter).status, 0, 'FY4 a question asked before the Yes and still open is no later word');
    ok(old, ['answer', early, 'not yet', '--choice', 'Edit']);
    refused(merge('ns', yesAfter), new RegExp(`${early}, about ${re(rel)}, is the owner's later word`), 'FY4 answered after the Yes: the owner\'s later word');
    // the supervisor's relay of the owner's words from chat is not the owner's own pick
    const chat = legacy('ns');
    const said = run(old, ['answer', chat, 'Yes, add as drafted', '--from-chat', '--said', 'sure go ahead'], SUP);
    assert.equal(said.status, 0, said.err);
    refused(merge('ns', chat), /not its recommendation \(it has none\)/, 'FY4 a chat relay approves nothing');
    // nor is the supervisor's relay of the owner's turn in a thread
    const thr = legacy('ns');
    const t = /t-\d{8}-\d{9}-[a-z0-9-]+/.exec(ok(old, ['thread', 'new', 'About the North star draft']))[0];
    ok(old, ['thread', 'reply', t, `Asking you here too: ${thr}`, '--refs', `question:${thr}`], SUP);
    const u = /u-\d{8}-\d{9}-[a-z0-9-]+/.exec(ok(old, ['thread', 'say', t, 'Yes, add as drafted']))[0];
    const relayed = run(old, ['answer', thr, 'Yes, add as drafted', '--from-turn', u], SUP);
    assert.equal(relayed.status, 0, relayed.err);
    refused(merge('ns', thr), /not its recommendation \(it has none\)/, 'FY4 a thread relay approves nothing');
    // the owner's own pick lands it, until a later question asks about the file: open, then answered otherwise
    const first = legacy('ns');
    ok(old, ['answer', first, '--choice', 'Yes, add as drafted']);
    assert.equal(merge('ns', first).status, 0, 'FY4 the earlier Yes lands while it is the latest word');
    const reask = run(old, ['ask', '--question', 'Land the North star as in [[draft]]? You said yes earlier.', '--options', 'Yes, land it as drafted', 'Edit', '--recommendation', 'Yes, land it as drafted', '--class', 'strategy-change', '--reasons', 'owner-only', '--stake', '2', '--urgency', '1', '--new-because', 'the merge needed it', '--from', ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'reask'], SUP).split('\n')[0].trim(), '--links', JSON.stringify([{ name: 'draft', title: 'The strategy', path: rel, ref: 'chore-ns' }])], SUP);
    assert.equal(reask.status, 0, reask.err);
    refused(merge('ns', first), new RegExp(`${reask.out.trim()}, about ${re(rel)}, is the owner's later word`), 'FY4 a later open question: the earlier Yes waits');
    ok(old, ['answer', reask.out.trim(), 'drop the values', '--choice', 'Edit']);
    refused(merge('ns', first), new RegExp(`${reask.out.trim()}, about ${re(rel)}, is the owner's later word`), 'FY4 the owner\'s later Edit voids the earlier Yes');
    // main already has the pinned draft: nothing for the old Yes to land
    onMain(rel, T);
    chore('again', (w) => { write(path.join(w, rel), T); write(path.join(w, `${P}/designs/notes.md`), 'n\n'); });
    const late = legacy('ns');
    ok(old, ['answer', late, '--choice', 'Yes, add as drafted']);
    refused(merge('again', late), /not its recommendation \(it has none\)/, 'FY4 main has the draft already: approves nothing');
  } finally { W.done(); }
});
