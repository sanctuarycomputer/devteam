// The owner's pick on a question (kit-1694): ownerPick reads 'pass', 'defer', 'no' or null from the
// pick alone (the owner's own, or the supervisor's reading the view still counts), never from words;
// answer takes an owner-action card's label as the pick, posted as the choice; and the kit's literals that
// write an owner-action's labels stay equal to OWNER_ACTION_CHOICES.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit } from './lib/kit.mjs';

const SRC = fs.readFileSync(path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
// a top-level declaration of the script, from its first line to its closing line at column 0
const decl = (src, head, close) => {
  const i = src.indexOf(`\n${head}`);
  assert.ok(i >= 0 && src.indexOf(`\n${head}`, i + 1) < 0, `one "${head}" in the script`);
  const j = src.indexOf(`\n${close}\n`, i + 1);
  assert.ok(j > i, `"${head}" ends with "${close}"`);
  return src.slice(i + 1, j + 1 + close.length);
};
const loadPick = () => vm.runInContext(`${decl(SRC, 'const OWNER_ACTION_CHOICES = ', ']);')}\n${decl(SRC, 'function ownerPick(', '}')}\n;({ OWNER_ACTION_CHOICES, ownerPick })`, vm.createContext({}));
// one label of each entry, in the entry's order: what a literal that writes the labels must be
const perEntry = (C, labels) => {
  assert.equal(labels.length, C.length, `one label per entry: ${JSON.stringify(labels)}`);
  labels.forEach((l, i) => assert.ok(C[i].labels.includes(l), `"${l}" is a label of entry ${i} (${JSON.stringify(C[i].labels)})`));
};
const CHOICES = JSON.stringify([{ label: 'Done' }, { label: "Can't right now" }]);

test('the kit\'s literals that write an owner-action\'s labels equal OWNER_ACTION_CHOICES\' labels', () => {
  const { OWNER_ACTION_CHOICES: C } = loadPick();
  assert.deepEqual(JSON.parse(JSON.stringify(C)), [{ labels: ['Done'], outcome: 'pass' }, { labels: ['Can’t right now', "Can't right now"], outcome: 'defer' }]);
  const labelsIn = (text) => [...text.matchAll(/label: (['"])(.*?)\1/g)].map((m) => m[2]);
  // the dashboard's card (index.html doneCant)
  const html = fs.readFileSync(path.join(kit, 'dashboard', 'index.html'), 'utf8');
  const dc = html.split('\n').filter((l) => /^\s*const doneCant = \[/.test(l));
  assert.equal(dc.length, 1, 'one doneCant in index.html');
  perEntry(C, labelsIn(dc[0]));
  // browserHandover's ask
  const bh = decl(SRC, 'async function browserHandover(', '}');
  const ch = bh.split('\n').filter((l) => /choices: JSON\.stringify\(\[/.test(l));
  assert.equal(ch.length, 1, 'one choices literal in browserHandover');
  perEntry(C, labelsIn(ch[0].slice(ch[0].indexOf('choices: JSON.stringify(['))).slice(0, 2));
  // ask's refusal of an owner-action with a recommendation
  const ref = [...SRC.matchAll(/an owner-action question takes no --recommendation: its card offers only (.+?) and (.+?), so /g)];
  assert.equal(ref.length, 1, 'one owner-action refusal in the ask path');
  perEntry(C, [ref[0][1], ref[0][2]]);
});

test('ownerPick on views made by hand: each guard holds alone', () => {
  const { ownerPick } = loadPick();
  const own = { status: 'answered', answered_by: 'owner', in_words: false, choice: 'Yes', label: 'Yes', channel: 'cli', kind: 'owner-decision', recommendation: 'Yes', read_by: null };
  assert.equal(ownerPick(own), 'pass');
  for (const [why, change] of [
    ['not answered (with an owner beside it)', { status: 'defaulted' }],
    ['not the owner', { answered_by: 'supervisor (default)' }],
    ['recorded from chat', { channel: 'chat' }],
    ['recorded from a thread', { channel: 'thread' }],
    ['an unkeyed line', { in_words: null }],
    ['words with no reading that counts', { in_words: true, read_by: null }],
    ['a choice that is no string', { choice: null }],
    ['no recommendation, not an owner-action', { recommendation: '' }],
    ['nothing', null],
  ]) assert.equal(ownerPick(change === null ? null : { ...own, ...change }), null, why);
  assert.equal(ownerPick({ ...own, in_words: true, choice: null, read_by: 'supervisor', label: 'Yes' }), 'pass', 'a reading that counts');
  assert.equal(ownerPick({ ...own, in_words: true, choice: null, read_by: 'supervisor', label: 'No' }), 'no', 'a reading of another label');
  assert.equal(ownerPick({ ...own, choice: ' yes ' }), 'pass', 'the recommendation as questionLabels spells a label');
  const oa = { ...own, kind: 'owner-action', recommendation: '' };
  assert.deepEqual(['Done', 'Can’t right now', "Can't right now", 'done', 'Done ', 'Can’t right now: x', 'Cant right now', 'Yes'].map((c) => ownerPick({ ...oa, choice: c })), ['pass', 'defer', 'defer', null, null, null, null, null]);
  assert.equal(ownerPick({ ...oa, recommendation: 'Done', choice: 'Done ' }), null, 'an owner-action reads by its labels even with a recommendation on an older line');
});
