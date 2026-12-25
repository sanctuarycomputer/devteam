// An owner turn's pane line carries its first 300 bytes (deliverOwnerTurn's cut); a turn that fits
// is marked (whole), so the agent may answer from the line and skip thread show (supervisor.md §13).
// 300 bytes are marked, 301 are cut and not; a multibyte turn is counted in bytes, not characters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { threadsFixture, hasTmux, until } from './lib/kit.mjs';

test('a pane line that holds the whole turn says (whole); a cut one does not', { skip: hasTmux ? false : 'no tmux' }, async (t) => {
  const F = threadsFixture('owner-turn-whole');
  t.after(() => F.done());
  const pane = F.standIn();
  const P = { DEVTEAM_SUPERVISOR: pane.target };
  const lineOf = async (T, what) => {
    await until(() => pane.typed().split(/[\r\n]+/).filter((l) => l.includes(`thread show ${T}`)).length >= what.n, what.say);
    return pane.typed().split(/[\r\n]+/).filter((l) => l.includes(`thread show ${T}`))[what.n - 1];
  };
  const [T] = F.owner(['thread', 'new', 'w'.repeat(300), '--title', 'whole'], P).split('\n');
  assert.equal(await lineOf(T, { n: 1, say: '300 bytes typed' }), `[devteam thread ${T} from owner] ${'w'.repeat(300)} (whole) — devteam.mjs thread show ${T}`);
  F.owner(['thread', 'say', T, 'w'.repeat(301)], P);
  assert.equal(await lineOf(T, { n: 2, say: '301 bytes typed' }), `[devteam thread ${T} from owner] ${'w'.repeat(300)}… — devteam.mjs thread show ${T}`);
  // 150 two-byte characters are 300 bytes; one more is 302
  F.owner(['thread', 'say', T, 'é'.repeat(150)], P);
  assert.match(await lineOf(T, { n: 3, say: '300 bytes of é typed' }), new RegExp(`\\] ${'é'.repeat(150)} \\(whole\\) — `));
  F.owner(['thread', 'say', T, 'é'.repeat(151)], P);
  const cut = await lineOf(T, { n: 4, say: '302 bytes of é typed' });
  assert.match(cut, new RegExp(`\\] ${'é'.repeat(150)}… — `));
  assert.doesNotMatch(cut, /\(whole\)/);
});
