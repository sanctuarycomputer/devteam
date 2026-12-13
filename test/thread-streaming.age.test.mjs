// kit-797 (QT-S7; dev-710's W1): a reply handed over a paragraph at a time. The replier hands
// over each paragraph but the last with `thread reply <t> --part <n> "<words>"`, then writes the turn
// with `thread reply <t> --after-parts "<last words>"`. The parts sit on the thread's working record
// (run/thread-working.json, markThreadWorking), never as a log line; /api/threads serves them
// (threadWorking). kit-718 adds the page's cases (qt-stream).
// kit-1209: split from test/thread-streaming.test.mjs (age tick, P8)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-page.mjs';
import { measureAt, SIZES } from './lib/measure.mjs';
import { pageWorld, ago, J, PARTIAL, DOT, META } from './lib/kit-1209-thread-streaming.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await pageWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('reply streams page checks: markup as text, the dot alone, stopped writing, a reply started and not finished, the layout: age tick', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { S, p, soon, go, reads, live } = await WORLD(t);
  await t.test('an age tick alone does not redraw the chat', async () => {
    const { T, U } = S.thread('Age tick');
    await go(T);
    // part_at 100 s old: drawn stopped at some age, then the age turns within the next minute (a bound, no window)
    S.setRec(T, () => live(U, { partial: 'tick', parts: 1, part_at: ago(100000) }));
    await soon(`/^Supervisor · stopped writing \\d+m$/.test(${META})`, 'stopped, with its age');
    const age0 = await p.ev(META);
    await p.ev(`void (window.__redraws = 0, new MutationObserver((m) => { window.__redraws += m.length; }).observe(document.getElementById('tl-c-turns'), { childList: true }))`);
    await soonIn(p, 90000)(`/^Supervisor · stopped writing \\d+m$/.test(${META}) && ${META} !== ${J(age0)}`, 'its age turns');
    await reads(2);
    assert.equal(await p.ev('window.__redraws'), 0, 'an age tick alone does not redraw the chat');
  });

});

test('reply streams page checks: markup as text, the dot alone, stopped writing, a reply started and not finished, the layout: P8', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { S, p, live, port } = await WORLD(t);
  await t.test('P8 the layout holds at 1440, 720 and 390 px, light and dark, streaming and stopped', async () => {
    const { T, U } = S.thread('Layout');
    const word = 'a'.repeat(300);
    const o = { view: '#no-such-view', inbox: '#no-such-inbox', ignore: '.term-screen' };
    // measure() leaves out what the scrolling .tl-turns holds: the bubble's own check
    const FIT = `(() => { const b = ${PARTIAL}, c = document.getElementById('tl-c-turns'); if (!b) return ['no bubble']; const r = b.getBoundingClientRect(), q = c.getBoundingClientRect(), x = b.firstElementChild, out = []; if (x.scrollWidth > x.clientWidth || b.scrollWidth > b.clientWidth) out.push('overflow: the bubble\\'s words are wider than it by ' + (x.scrollWidth - x.clientWidth) + 'px'); if (r.left < q.left - 1 || r.right > q.right + 1) out.push('overflow: the bubble sticks out of the chat'); return out; })()`;
    const settled = `!document.getAnimations().some((a) => a.playState === 'running' && !a.effect?.target?.closest?.('.tl-typing'))`;
    for (const dark of [false, true]) {
      await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
      for (const stopped of [false, true]) {
        for (const size of SIZES) {
          S.setRec(T, () => live(U, { partial: word, parts: 1, part_at: stopped ? ago(61000) : new Date().toISOString() }));
          // a read the page began before this write may land after it: ready waits for one begun after (kit-1271)
          const s0 = await p.ev("typeof TL === 'undefined' ? 0 : TL.seq");
          const ready = `typeof TL !== 'undefined' && TL.open === ${J(T)} && TL.have > ${s0} && !!${PARTIAL} && ${stopped ? `!${DOT}` : `!!${DOT}`} && ${settled}`;
          const res = await measureAt(p, `http://127.0.0.1:${port}/#talk/${T}`, { sizes: [size], ready, ...o });
          const fit = await p.ev(FIT);
          for (const [at, fails] of Object.entries(res)) assert.deepEqual([...fails, ...fit], [], `the layout holds: ${stopped ? 'stopped' : 'streaming'}, ${dark ? 'dark' : 'light'}, ${at}: ${[...fails, ...fit].join('; ')}`);
        }
      }
    }
  });
});
