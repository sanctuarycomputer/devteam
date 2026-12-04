// kit-711: one compound text box everywhere on the dashboard (design question-threads.md, The text box; owner D5,
// E1). Each owner text field is one bordered box (.cbox) holding its textarea, kit-171's file pills and a bottom
// row (.cbar) with the paperclip and the hint "⌘↵ to send" ("Ctrl+↵ to send" off macOS), the main button outside
// it to its right, bottom-aligned (.cb-row). Cmd+Enter (macOS) or Ctrl+Enter (elsewhere) presses that button;
// Enter and Shift+Enter are new lines. A box starts one line tall (34 px) and grows to 160 px, then scrolls. A
// secret's box reads a file into the field in the browser and never uploads it.
// Real headless Chrome over a real dashboard (a threads fixture, DEVTEAM_BOX=off, so POST /upload is the
// laptop's route). The page's fetch is wrapped only to record what it posts.
// Run: /usr/local/bin/node --test --test-concurrency=2 test/compound-box.test.mjs (Node 22: on 18 the Chrome
// tests skip)
// This file (kit-1207): T3's parts 1 (grows) and 2 (the measure, light, at 1440, 720 and 390), split from
// compound-box.test.mjs, on one setup in a file-level before (test/lib/kit-1207-compound-box.mjs); the
// measure, dark, is in compound-box.grows-dark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { DEFAULTS, SIZES } from './lib/measure.mjs';
import { J, X, P, IGNORE, measureBoxes, compoundBoxFile } from './lib/kit-1207-compound-box.mjs';

compoundBoxFile();

test('compound box grows: one line when empty, to 160 px as lines are typed, then it scrolls inside; and the measure check passes (part 1 of 4: grows)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const NOTE = `#th-inbox [id="q-${X.Q.card}"] textarea[data-q]`;
  const size = (sel) => P.p.ev(`(() => { const f = document.querySelector(${J(sel)}); return { h: f.getBoundingClientRect().height, scrolls: f.scrollHeight > f.clientHeight + 1, overflow: getComputedStyle(f).overflowY }; })()`);

  await t.test('compound box grows: 34 px empty, 160 px at most, then scrolling', async () => {
    for (const [field, open] of [[NOTE, () => P.card(`q:${X.Q.card}`, `q-${X.Q.card}`)], ['#tl-c-text', () => P.go(`#talk/${X.T}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.T)}`, "T's card")]]) {
      await open();
      const empty = await size(field);
      assert.ok(Math.abs(empty.h - 34) <= 2, `${field} empty: ${empty.h} px, not 34`);
      await P.p.ev(`document.querySelector(${J(field)}).focus()`);
      const heights = [];
      for (let i = 0; i < 14; i++) { await P.p.key('x'); await P.enter(0); heights.push((await size(field)).h); }
      assert.ok(heights[1] > empty.h + 10, `${field} grows with its lines: ${heights.join(', ')}`);
      const full = await size(field);
      assert.ok(Math.abs(full.h - 160) <= 8, `${field} at most 160 px: ${full.h}`);
      assert.equal(full.scrolls, true, `${field}: the rest scrolls inside`);
      assert.equal(full.overflow, 'auto');
      for (let i = 0; i < 4; i++) { await P.p.key('y'); await P.enter(0); }
      assert.ok(Math.abs((await size(field)).h - full.h) <= 0.5, `${field} stops growing`);
      await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      assert.ok(Math.abs((await size(field)).h - 34) <= 2, `${field}: emptied, one line again`);
    }
  });
});

test('compound box grows: one line when empty, to 160 px as lines are typed, then it scrolls inside; and the measure check passes (part 2 of 4: measure, light, at 1440, 720 and 390)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async () => {
  assert.notEqual(IGNORE, DEFAULTS.ignore, '.no-shell taken out of the ignore list');
  const bad = await measureBoxes(false, SIZES);
  assert.deepEqual(bad, []);
});
