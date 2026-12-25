// Records in home: a final review record names the home commit of the records it reviewed ("- Records:
// <sha>"). A record written without it is refused with the way to fix it, and the line added later on
// home's ticket/<id> (a fill-in) keeps the verdict, so the ticket merges through merge, not by hand.
// And a clean merge of home's main into the records branch after the finals keeps the records verdict,
// so merge --landed logs a ticket whose two PRs were merged by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { write, json, review } from './lib/kit.mjs';
import { homeRecords, readyInHome, recordsFixture } from './lib/multirepo-home-fixture.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };

test('merge --landed with records in home: a merge of home main into the records branch after the finals keeps the verdict', () => {
  const F = recordsFixture('merge-landed-main-merge');
  const { old, g, okIn, runIn } = F;
  const id = 'console-01-a';
  try {
    const r = readyInHome(F, id);
    // home's main moves on (another ticket's merge), and the records branch merges it in after the finals
    const side = path.join(F.base, 'home-side');
    g(['clone', '-q', '-b', 'main', g(['remote', 'get-url', 'origin'], old), side], F.base);
    write(path.join(side, 'docs/devteam/project/notes-elsewhere.md'), 'another ticket\n');
    g(['add', '-A'], side); g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'elsewhere'], side); g(['push', '-q', 'origin', 'main'], side);
    g(['fetch', '-q', 'origin'], r.rw);
    g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'merge', '-q', '--no-ff', '-m', 'Merge origin/main', 'origin/main'], r.rw);
    g(['push', '-q', 'origin', `ticket/${id}`], r.rw);
    const head = g(['rev-parse', 'HEAD'], r.rw);
    // both merged by hand: the code on console's main, the records on home's
    g(['fetch', '-q', 'origin'], F.console);
    g(['merge', '-q', '--no-ff', '-m', 'Merge pull request', `origin/ticket/${id}`], F.console);
    g(['push', '-q', 'origin', 'trunk'], F.console);
    g(['fetch', '-q', 'origin', `ticket/${id}`], side);
    g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'merge', '-q', '--no-ff', '-m', 'Merge records', 'FETCH_HEAD'], side);
    g(['push', '-q', 'origin', 'main'], side);
    g(['fetch', '-q', 'origin'], old);
    const res = runIn(old, ['merge', id, '--landed'], SUP);
    assert.equal(res.status, 0, `${res.out}\n${res.err}`);
    assert.match(res.out, /every check passed/);
    const acts = json(okIn(old, ['log', '--type', 'act', '--json'])).filter((a) => a.class === 'merge-word' && (a.refs ?? []).includes(id));
    assert.equal(acts.length, 1);
    assert.match(acts[0].what, new RegExp(`records at ${head} in home`));
  } finally { F.done(); }
});

test('records in home: a final without "- Records:" is refused with the fix, and the line added later keeps the verdict', () => {
  const F = recordsFixture('records-line-fill-in');
  const { old, g, runIn } = F;
  const id = 'console-01-a';
  const T = `docs/devteam/project/tickets/${id}`;
  try {
    const r = readyInHome(F, id);
    const check = () => runIn(old, ['check-ticket', id]);
    assert.equal(check().status, 0, check().out);
    // a second final, written the way a reviewer forgets the line: the records reviewed only in prose
    const text = `- Reviewed: console ${r.code}, records home ${r.head}\n${review('reviewer-c', r.code)}`;
    const written = homeRecords(F, id, { 'reviews/final-1b.md': text });
    const out = check().out;
    assert.match(out, /final-1b\.md: no "- Records: <full sha>" line/);
    assert.match(out, new RegExp(`Add that line to the record on home's ticket/${id} before the records land, naming the home commit the reviewer read, from before the record was committed`));
    assert.match(out, /never the branch head; added so, it keeps the verdict/);
    assert.doesNotMatch(out, /--landed/);
    // the trap: naming the branch head, where the record already exists, is no fill-in, so it is refused
    const wrong = homeRecords(F, id, { 'reviews/final-1b.md': `- Records: ${written.sha}\n${text}` });
    const refused = check();
    assert.notEqual(refused.status, 0, refused.out);
    assert.match(refused.out, /final-1b\.md: its records verdict is at \w{12}, which does not hold at home's \w{12}/);
    g(['reset', '-q', '--hard', written.sha], wrong.rw);
    g(['push', '-q', '--force', 'origin', `ticket/${id}`], wrong.rw);
    // the line added after the review, naming the records the reviewer read: a fill-in, so the verdict holds
    homeRecords(F, id, { 'reviews/final-1b.md': `- Records: ${r.head}\n${text}` });
    const after = check();
    assert.equal(after.status, 0, after.out);
    assert.doesNotMatch(after.out, /no "- Records:/);
    g(['fetch', '-q', 'origin'], old);
    assert.ok(g(['show', `origin/ticket/${id}:${T}/reviews/final-1b.md`], old).startsWith(`- Records: ${r.head}`));
  } finally { F.done(); }
});

test('records in home: a malformed "- Records:" line is told apart, and needs a new final pass', () => {
  const F = recordsFixture('records-line-malformed');
  const { old, g, runIn } = F;
  const id = 'console-01-a';
  try {
    const r = readyInHome(F, id);
    const check = () => runIn(old, ['check-ticket', id]);
    // back to the records as the finals left them (this fixture's own branch only)
    const back = () => { g(['reset', '-q', '--hard', r.head], r.rw); g(['push', '-q', '--force', 'origin', `ticket/${id}`], r.rw); };
    for (const line of [`- Records: ${r.head.slice(0, 7)}`, `- Records: home ${r.head}`]) {
      homeRecords(F, id, { 'reviews/final-1b.md': `${line}\n${review('reviewer-c', r.code)}` });
      const out = check().out;
      assert.match(out, /final-1b\.md: its "- Records:" line names no full 40-character SHA/, line);
      assert.match(out, /a new final pass in its track, with the line right, takes its place/, line);
      assert.doesNotMatch(out, /final-1b\.md: no "- Records: <full sha>" line/, line);
      // correcting the line in place is no fill-in: the records verdicts no longer hold
      homeRecords(F, id, { 'reviews/final-1b.md': `- Records: ${r.head}\n${review('reviewer-c', r.code)}` });
      const fixedInPlace = check();
      assert.notEqual(fixedInPlace.status, 0, fixedInPlace.out);
      assert.match(fixedInPlace.out, /its records verdict is at \w{12}, which does not hold/);
      back();
    }
    // a new pass in the track, with the line right, takes its place
    homeRecords(F, id, { 'reviews/final-1b.md': `- Records: home ${r.head}\n${review('reviewer-c', r.code)}` });
    assert.match(check().out, /final-1b\.md: its "- Records:" line names no full/);
    homeRecords(F, id, { 'reviews/final-2b.md': `- Records: ${r.head}\n${review('reviewer-c', r.code)}` });
    const after = check();
    assert.equal(after.status, 0, after.out);
  } finally { F.done(); }
});
