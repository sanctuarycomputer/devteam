// kit-109: a thread about a live session's work goes straight to that session, which replies in it.
// Its card, in Chrome (done-when 7's S7b and S7c, kit-1208's split of test/session-threads.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dashboardOnFreePort, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { W, FEAT, P, NO_TMUX, item, month, fixture } from './lib/kit-1208-session-threads.mjs';

// ---- done-when 7: the card, in Chrome
test("S7b: in Chrome the card labels a session's turn with its writer", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 }, async (t) => {
  const later = cleanup(t);
  const F = threadsFixture('session-card');
  later(() => F.done());
  F.sup(['feature', 'add', 'olap', '--json', JSON.stringify({ title: 'Overlap', goals: [F.goal], stories: [{ id: 'OL-S1', text: 'a story', release: 'v1.0.0' }] })]);
  F.sup(['ticket', 'add', W, '--json', JSON.stringify({ title: W, feature: 'olap', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['OL-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  const T = F.owner(['thread', 'new', '--title', 'Button', '--subject', item(`ticket:${W}`), '--', 'Move the button']).split('\n')[0];
  const T2 = F.owner(['thread', 'new', '--title', 'Plan', '--subject', item(`planner:${FEAT}`), '--', 'Two tiers?']).split('\n')[0];
  F.hand(W, { type: 'turn', thread: T, text: 'Moved it' }, 0, `${W}.jsonl`);
  F.hand(P, { type: 'turn', thread: T2, text: 'Two tiers it is' }, 0, `${P}-${month()}.jsonl`);
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  // a hash change re-renders the card in place, so the previous thread's turns can still be read:
  // wait for the words wanted, or time out with the last ones seen
  const label = async (id, want) => {
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#talk/${id}` });
    let s = '';
    for (let i = 0; i < 300; i++) {
      s = await p.ev(`TL.open === '${id}' ? [...document.querySelectorAll('#tl-c-turns .tl-turn .meta')].map((e) => e.textContent).join('|') : ''`).catch(() => '');
      if (want.test(s)) return s;
      await new Promise((r) => setTimeout(r, 100));
    }
    return s;
  };
  const agent = new RegExp(`\\|The agent on ${W} · `);
  const planner = new RegExp(`\\|The planner for ${FEAT} · `);
  assert.match(await label(T, agent), agent, "the worker's turn names its session in plain words");
  assert.match(await label(T2, planner), planner, "the planner's turn names it");
});

test("S7c: in Chrome a turn sent from the card into a live session's thread names that session, typed or held, never the supervisor", { skip: canDrive && !NO_TMUX ? false : 'needs Chrome, a Node with WebSocket, and tmux', timeout: 240000 }, async (t) => {
  const later = cleanup(t);
  const F = fixture('session-card-send');
  later(() => F.done());
  F.ticket(W);
  F.phase(W, 'build');
  // a second window keeps the fleet's session up when W's is replaced by an asking one
  F.pane('spare');
  F.pane(W);
  const { T } = F.newThread(item(`ticket:${W}`), 'first words');
  const { dash, port } = await dashboardOnFreePort(F.old, F.env(F.OWN));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#talk/${T}` });
  for (let i = 0; i < 300 && !(await p.ev(`!document.getElementById('tl-card').hidden && TL.open === '${T}'`).catch(() => false)); i++) await new Promise((r) => setTimeout(r, 100));
  const seen = [];
  // send from the card, then read the line under the turns until it says want: every line it showed is kept
  const send = async (words, want) => {
    await p.ev(`(() => { const ta = document.getElementById('tl-c-text'); ta.value = ${JSON.stringify(words)}; ta.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-tl-send]').click(); return true; })()`);
    let last = '';
    for (let i = 0; i < 200; i++) {
      last = await p.ev(`document.getElementById('tl-c-state')?.textContent ?? ''`).catch(() => '');
      if (last) seen.push(last);
      if (want.test(last) && (await p.ev(`TL.threads.find((x) => x.id === '${T}')?.turns.some((u) => u.text === ${JSON.stringify(words)} && /^u-/.test(u.id))`).catch(() => false))) return last;
      await new Promise((r) => setTimeout(r, 100));
    }
    return last;
  };
  // the turn can land (the page's refresh) before the send's own reply sets the line: wait for it
  const sent = new RegExp(`^Sent to the agent on ${W}\\.$`);
  assert.match(await send('Move the button', sent), sent, 'typed into its pane');
  F.kill(W);
  F.asking(W);
  assert.match(await send('and the colour', /^Held/), new RegExp(`^Held: the agent on ${W}'s terminal is asking something`), 'held');
  assert.ok(!seen.some((x) => /Not delivered|supervisor/.test(x)), `the card never named the supervisor or "Not delivered": ${[...new Set(seen)].join(' | ')}`);
});
