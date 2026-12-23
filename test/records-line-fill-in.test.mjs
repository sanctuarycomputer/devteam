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
    homeRecords(F, id, { 'reviews/final-1b.md': text });
    const out = check().out;
    assert.match(out, /final-1b\.md: no "- Records: <full sha>" line/);
    assert.match(out, new RegExp(`Add that line to the record on home's ticket/${id}, naming the home commit the reviewer read \\(adding it later keeps the verdict\\)`));
    assert.match(out, new RegExp(`once they are on home's main by hand, merge ${id} --landed can't log them`));
    // the line added after the review: a fill-in, so the verdict holds and the ticket checks clean
    homeRecords(F, id, { 'reviews/final-1b.md': `- Records: ${r.head}\n${text}` });
    const after = check();
    assert.equal(after.status, 0, after.out);
    assert.doesNotMatch(after.out, /no "- Records:/);
    g(['fetch', '-q', 'origin'], old);
    assert.ok(g(['show', `origin/ticket/${id}:${T}/reviews/final-1b.md`], old).startsWith(`- Records: ${r.head}`));
  } finally { F.done(); }
});
