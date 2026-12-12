// kit-882's to-check card in a short window, in headless Chrome on the setup of fixtures/artifact-notes-viewer.
// kit-1239: split from test/artifact-notes-viewer.test.mjs, its lines moved byte for byte, so each file is well under its
// watchdog at CI's chrome concurrency. Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// kit-1209: split from test/artifact-notes-viewer.short.test.mjs (1280x360)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { shortWorld, replayShortCard } from './lib/kit-1209-artifact-notes-viewer.short.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await shortWorld(t); Object.assign(w1, await replayShortCard(t, w1)); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('the viewer: the to-check card in a short window (kit-882): 1280x360', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, shortCard } = await WORLD(t);
  for (const [w, h] of [[1280, 360]]) await sub(`A28: at ${w}x${h} every control of the to-check card is inside the window and under nothing`, async () => {
    const { each } = await shortCard();
    const bad = [];
    {
      bad.push(...await each(w, h, (corner, o) => `(() => {
        const card = document.getElementById('tl-card'), out = [], $ = (s) => card.querySelector(s);
        if (card.querySelectorAll('[data-ask-option]').length !== ${o.ask ? 3 : 0}) out.push('setup: the ask');
        if (!!$('#tl-c-ctx .sj-card') !== true) out.push('setup: the card');
        // (a held Resolve is see-through: asked as it is once settled)
        $('[data-tl-accept]')?.classList.remove('waiting');
        for (const s of ['.tl-addr [data-tl-show]', '.tl-addr [data-tl-accept]', '#tl-c-text', '[data-tl-send]']) {
          const e = $(s), r = e?.getBoundingClientRect();
          if (!r || !(r.width > 10 && r.height > 10) || r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) { out.push(s + ' is at ' + (r ? [r.left, r.top, r.right, r.bottom].map(Math.round) : 'none') + ' in ' + innerWidth + 'x' + innerHeight); continue; }
          for (const f of [0.15, 0.5, 0.85]) { const hit = document.elementFromPoint(r.left + r.width * f, r.top + r.height * f); if (!e.contains(hit)) { out.push(s + ' is under ' + (hit ? hit.id || hit.className || hit.tagName : 'nothing')); break; } }
        }
        // the state line as the case means it: '… is responding…' over one line (the supervisor) or two (a session; one
        // in the sheet, as wide as the window), its height against one line's, measured with one word in it
        if (${!!o.work}) {
          const st = document.getElementById('tl-c-state'), box = st.parentElement, words = st.textContent, lines = ${o.work === 'supervisor' ? 1 : 2} === 2 && !card.classList.contains('sheet') ? 2 : 1;
          const h = box.getBoundingClientRect().height; st.textContent = 'x'; const one = box.getBoundingClientRect().height; st.textContent = words;
          if (!/ is responding…$/.test(words) || h < lines * one - 1) out.push('setup: the state line ' + JSON.stringify(words) + ' is ' + Math.round(h) + 'px, ' + lines + ' line(s) of ' + Math.round(one) + 'px');
        }
        return out; })()`));
    }
    assert.deepEqual(bad, [], 'every control in reach');
  });
});
