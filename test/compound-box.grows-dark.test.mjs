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
// This file (kit-1207): T3's parts 3 (the measure, dark, at 1440) and 4 (dark, at 720 and 390), split from
// compound-box.test.mjs, on one setup in a file-level before (test/lib/kit-1207-compound-box.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { SIZES } from './lib/measure.mjs';
import { measureBoxes, compoundBoxFile } from './lib/kit-1207-compound-box.mjs';

compoundBoxFile();

test('compound box grows: one line when empty, to 160 px as lines are typed, then it scrolls inside; and the measure check passes (part 3 of 4: measure, dark, at 1440)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async () => {
  const bad = await measureBoxes(true, SIZES.slice(0, 1));
  assert.deepEqual(bad, []);
});

test('compound box grows: one line when empty, to 160 px as lines are typed, then it scrolls inside; and the measure check passes (part 4 of 4: measure, dark, at 720 and 390)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async () => {
  const bad = await measureBoxes(true, SIZES.slice(1));
  assert.deepEqual(bad, []);
});
