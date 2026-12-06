// The draft test's later subtests (kit-106): the poll's guards (C9), a framed viewer tab (C10) and
// kit-206's outline, which a draft never shows (C6). Split from artifact-live-reload.test.mjs by kit-757
// so neither file nears CI's 300 s per-file watchdog; the top-level test keeps its name, and this file
// sets up a stage of its own (lib/artifact-live.mjs's draftStage). Headless Chrome against a real
// dashboard, the fingerprint route faked in the page; skipped where Chrome can't be driven.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1206: split from test/artifact-live-reload.guards.test.mjs (C6 (a draft), C6 (main))
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, SLUG, WT, sleep, soonIn, mock, land } from './lib/artifact-live.mjs';
import { world } from './lib/kit-1206-artifact-live-reload.guards.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

process.env.DEVTEAM_DATA_REUSE_MS = '3000';
const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('a viewer on a draft reloads by itself when its fingerprint changes (part 5 of 6: C6 (a draft))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { edit, p, soon, DASH_DRAFT, open } = await WORLD(t);
    const watchStale = `(() => { window.__wasStale = false; const b = document.getElementById('av-reload'); const look = () => { if (b.classList.contains('stale')) window.__wasStale = true; }; look(); new MutationObserver(look).observe(b, { attributes: true }); return true; })()`;
    const row = `(DATA?.library?.artifacts ?? []).find((a) => a.slug === ${J(SLUG)} && a.at === ${J(WT)})?.fp ?? null`;
    await open(DASH_DRAFT, WT, 'v1');
    await soon(`!!(${row})`, "the Library's row for the draft");
    const listed = await p.ev(row);
    await p.ev(watchStale);
    // the files change on disk: /api/data lists the new fp; the fake says nothing changed, so no reload
    edit('v2');
    await soonIn(p, 90000)(`(${row}) !== ${J(listed)}`, "the dashboard's read lists the draft's new fingerprint");
    await sleep(1000);
    assert.equal(await p.ev('window.__wasStale'), false, 'the draft never had the outline');
});

test('a viewer on a draft reloads by itself when its fingerprint changes (part 6 of 6: C6 (main))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { F, p, DASH_MAIN, open, asks } = await WORLD(t);
    const watchStale = `(() => { window.__wasStale = false; const b = document.getElementById('av-reload'); const look = () => { if (b.classList.contains('stale')) window.__wasStale = true; }; look(); new MutationObserver(look).observe(b, { attributes: true }); return true; })()`;
    // main: a second commit changes main's fingerprint; the frame loads it again by itself, and the
    // outline kit-206 had never shows (ruling A1, d-20261121-041756284)
    await open(DASH_MAIN, 'main', 'main');
    await p.ev(watchStale);
    land(F, mock('main2'));
    await soonIn(p, 90000)(`__titles.some((x) => x.title === 'main2')`, 'main reloaded to main2 by itself');
    await sleep(1000);
    assert.equal(await p.ev('window.__wasStale'), false, "main never had kit-206's outline");
    assert.equal(await p.ev(`document.getElementById('av-reload').classList.contains('stale')`), false, 'no outline after the reload');
    assert.equal(await asks(), 0, 'main: no /api/artifact-fp ask');
});
