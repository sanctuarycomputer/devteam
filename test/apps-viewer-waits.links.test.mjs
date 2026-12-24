// The viewer a p link opens (kit-273's head, kit-1586 in the app): L1-L4 one press closes it, whatever is remembered or
// opened over it, and nothing remembered is written over its p head; L5 the frame's own page kept on a second route; L6 an
// earlier version reads as picked from the list. Split from apps-viewer-waits.test.mjs (its late answers, E1-E9).
// Runs on the page the kit's CLI serves: the old page in the kit, the built app in the tree (the parity run, or
// node test/split/apps-try.mjs test/apps-viewer-waits.links.test.mjs). Skipped where Chrome can't be driven.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { canDrive } from './lib/chrome.mjs';
import { J, VIEWER_UP } from './fixtures/artifact-viewer/harness.mjs';
import { notes } from './fixtures/artifact-notes-viewer/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('the viewer a p link opens: one press closes it, a routed stage keeps its page, an earlier version reads as picked (kit-273, kit-1586)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { sub, tabOf, F } = await notes(t, 'apps-viewer-links');
  // main's pricing changed once, so the first one landed is an earlier version
  const DIR = 'docs/devteam/project/artifacts/pricing';
  const tree = execFileSync('git', ['-C', F.old, 'rev-parse', `HEAD:${DIR}`], { encoding: 'utf8' }).trim();
  const index = path.join(F.old, DIR, 'index.html');
  fs.writeFileSync(index, cliRead(fs.readFileSync, fs, index, 'utf8').replace('Start trial', 'Start the trial'));
  F.g(['commit', '-qam', 'pricing: the button'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const P = encodeURIComponent('artifact/main/pricing');
  const up = (at, page = 'index.html') => `${VIEWER_UP} && AV.at === ${J(at)} && TS.at === ${J(at)} && TS.ready && TS.path === ${J(page)}`;
  // a fresh document at a head: what is remembered first, then the head loaded cold
  const cold = async (V, stored, head, ready) => {
    await V.p.ev(`(localStorage.removeItem('devteam.threads.open'), localStorage.removeItem('devteam.board.filters'), Object.entries(${J(stored)}).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v))), true)`);
    const url = await V.p.ev('location.origin + location.pathname');
    await V.p.send('Page.navigate', { url: 'about:blank' });
    await V.soon("location.href === 'about:blank'", 'setup: about:blank');
    await V.p.send('Page.navigate', { url: url + head });
    await V.soon(`typeof AV !== 'undefined' && typeof TS !== 'undefined' && ${ready}`, `${head}: the viewer up, cold`);
  };
  const oneX = async (V, what) => {
    await V.p.click('#av-close');
    await V.settle('!AV', 3000);
    await new Promise((r) => setTimeout(r, 500));
    const [open, head] = await V.p.ev('[!!AV, location.hash]');
    assert.deepEqual([open, /[?&]p=/.test(head)], [false, false], `${what}: one press closes it, at ${head}`);
  };
  for (const [name, stored, head] of [
    ['L1 nothing remembered', {}, `#library?p=${P}`],
    ['L2 a thread list remembered open', { 'devteam.threads.open': { v: 1, th: 'open' } }, `#library?p=${P}`],
    ['L3 a filter in the head, rewritten in place', { 'devteam.board.filters': { goal: 'g-1' } }, `#library?goal=g-1&x=1&p=${P}`],
  ]) {
    await sub(`${name}: a cold p link's viewer closes with one press`, async () => {
      const V = await tabOf({}, '#progress');
      await cold(V, stored, head, up('main'));
      // under the viewer: nothing remembered is written over its p head (thRemember), and the page under it is stamped
      // without p (filterHead)
      const [th, stampP] = await V.p.ev("[/[?&]th=/.test(location.hash), /[?&]p=/.test(String(history.state?.page ?? ''))]");
      assert.deepEqual([th, stampP], [false, false], `${name.slice(0, 2)}: no th written over the p head, the page under it without p`);
      await oneX(V, name.slice(0, 2));
    });
  }
  await sub('L4: Threads opened over the viewer adds no entry, and one press still closes it', async () => {
    const V = await tabOf({}, '#progress');
    await V.p.ev(`location.hash = '#progress?p=${P}'; void 0`);
    await V.soon(up('main'), 'L4 setup: up');
    const n = await V.p.ev('history.length');
    await V.p.ev("thGo({ th: 'open' }); void 0");
    await V.soon("document.body.classList.contains('threads-open')", 'L4 setup: Threads open');
    assert.equal(await V.p.ev('history.length'), n, 'L4: no entry added');
    // the head keeps its p (thReplace), and the page under it is stamped without p (thHead)
    assert.deepEqual(await V.p.ev("[/[?&]p=/.test(location.hash), /[?&]p=/.test(String(history.state?.page ?? ''))]"), [true, false], 'L4: p kept in the head, none in the page under it');
    await oneX(V, 'L4');
  });
  await sub('L5: a frame moved to another page stays there, unloaded, when the route runs again', async () => {
    const V = await tabOf({}, '#library');
    await V.p.ev(`location.hash = '#library?p=${P}'; void 0`);
    await V.soon(up('main'), 'L5 setup: up');
    await V.p.ev("document.getElementById('av-frame').contentWindow.location.href = '/artifact/main/pricing/faq.html'; void 0");
    await V.soon(`${up('main', 'faq.html')} && /path%3Dfaq.html/.test(location.hash)`, 'L5: the page it moved to, in the head');
    await V.p.ev("window.__f = document.getElementById('av-frame'); route(); void 0");
    assert.deepEqual(await V.p.ev("[document.getElementById('av-frame') === window.__f, TS.path, TS.ready]"), [true, 'faq.html', true], 'L5: the same frame, on its page');
  });
  await sub('L6: an earlier version a link names reads as if picked: its label, read-only, no Reload', async () => {
    const V = await tabOf({}, '#library');
    await cold(V, {}, `#library?p=${encodeURIComponent(`artifact/tree/${tree}/pricing`)}`, up(`tree:${tree}`));
    await V.soon('!!AV.picked', 'L6: its words, once the versions are read');
    const [picked, note, where, reload] = await V.p.ev("[AV.picked, document.getElementById('av-note').textContent, document.getElementById('av-where').textContent, document.getElementById('av-reload').hidden]");
    assert.deepEqual([picked.earlier, note, where, reload], [true, `Showing ${picked.label}, read-only`, picked.label, true], 'L6 the bar');
  });
});
