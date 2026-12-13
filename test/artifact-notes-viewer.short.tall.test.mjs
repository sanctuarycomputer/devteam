// kit-882's to-check card in a short window, in headless Chrome on the setup of fixtures/artifact-notes-viewer.
// kit-1239: split from test/artifact-notes-viewer.test.mjs, its lines moved byte for byte, so each file is well under its
// watchdog at CI's chrome concurrency. Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// kit-1209: split from test/artifact-notes-viewer.short.test.mjs (A29)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { shortWorld, replayShortCard } from './lib/kit-1209-artifact-notes-viewer.short.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await shortWorld(t); Object.assign(w1, await replayShortCard(t, w1)); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('the viewer: the to-check card in a short window (kit-882): A29', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, shortCard } = await WORLD(t);

  await sub('A29: at 1280x800 the card keeps its place, its cap and its floors, and the bar is its own', async () => {
    const { each } = await shortCard();
    const bad = await each(1280, 800, (corner) => `(() => {
      const card = document.getElementById('tl-card'), c = card.getBoundingClientRect(), out = [], $ = (s) => card.querySelector(s);
      if (card.style.maxHeight !== '' || getComputedStyle(card).maxHeight !== '560px') out.push('the cap is ' + (card.style.maxHeight || getComputedStyle(card).maxHeight));
      // where its rule puts it: the stage's corner, or tPlace beside its subject (the dock when it has none on screen)
      const st = document.getElementById('av-stage').getBoundingClientRect(), r = tlTargetRect(TL.threads.find((x) => x.id === TL.open).subject);
      const want = ${corner} ? st.top + 8 : r ? tPlace(r, card.offsetWidth, card.offsetHeight, innerWidth, innerHeight).top : innerHeight - 16 - c.height;
      if (Math.abs(c.top - want) > 0.5) out.push('its top is ' + c.top + ', its rule says ' + want);
      if ($('#tl-c-text').getBoundingClientRect().height !== 34 || getComputedStyle($('.tl-words')).minHeight !== '61px') out.push('the floors: the box ' + $('#tl-c-text').getBoundingClientRect().height + ', the words ' + getComputedStyle($('.tl-words')).minHeight);
      for (const id of ['av-prev', 'av-next', 'av-filter', 'av-ver', 'av-reload', 'av-tab', 'av-close']) {
        const e = document.getElementById(id), b = e?.getBoundingClientRect();
        if (!b || !b.width) continue;
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        if (!e.contains(hit)) out.push(id + ' is under ' + (hit ? hit.id || hit.className || hit.tagName : 'nothing'));
      }
      return out; })()`);
    assert.deepEqual(bad, [], 'nothing moves at 1280x800');
  });
});
