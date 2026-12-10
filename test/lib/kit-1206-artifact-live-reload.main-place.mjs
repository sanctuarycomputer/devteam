// kit-1206: test/artifact-live-reload.main-place.test.mjs's world, shared by its files (test/artifact-live-reload.main-place.test.mjs, test/artifact-live-reload.main-place.stage.test.mjs). Moved from that file byte for byte
// but for the edits tools/layout.json lists: its prelude (exported), the setup its parts share (one function per block),
// and each setup let a part reassigns, hoisted here so the parts read it live.
import assert from 'node:assert/strict';
import { dashboardOnFreePort, threadsFixture } from './kit.mjs';
import { cleanup, openChrome } from './chrome.mjs';
import { J, SLUG, PAGE, soonIn, placed, follower, land } from './artifact-live.mjs';

export let n = 0;

export async function world(t, opts = {}, H) {
  const later = cleanup(t);
  const F = threadsFixture('main-place');
  later(() => F.done());
  land(F, placed('m0'));
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  const B = `http://127.0.0.1:${port}`;
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE });
  const soon = soonIn(p);
  const VIEW = `${B}/view/artifact/${SLUG}`;
  // the page on the stage, from about:blank (a document of its own, its logs fresh), once its frame says ready
  const open = async (url, title) => {
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon(`location.href === 'about:blank'`, 'about:blank');
    await p.send('Page.navigate', { url });
    await soon(`typeof TS === 'object' && TS.kind === 'artifact' && TS.at === 'main' && TS.fp && (window.__titles ?? []).some((x) => x.title === ${J(title)})`, `${url}: main up at ${title}`);
  };
  const follow = follower(p, t);
  // main changes (a merged commit): the frame, marked, is replaced by a fresh one that says ready at `want`
  const landAndSee = async (want) => {
    const v = `m${++n}`;
    await p.ev(`(document.getElementById('av-frame').__before = 1, true)`);
    const t0 = await p.ev('Date.now()');
    land(F, placed(v));
    const got = await soonIn(p, 90000)(`__titles.find((x) => x.t > ${t0} && x.title.startsWith(${J(v)}))`, `main reloaded by itself to ${v}`);
    assert.equal(got.title, want(v), 'reloaded at the owner\'s place');
    assert.equal(await p.ev(`document.getElementById('av-frame').__before`), undefined, 'in a fresh frame');
    return v;
  };

  return { later, F, dash, port, B, chrome, p, soon, VIEW, open, follow, landAndSee };
}
