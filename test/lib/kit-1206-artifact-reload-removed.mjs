// kit-1206: test/artifact-reload-removed.test.mjs's world, shared by its files (test/artifact-reload-removed.test.mjs, test/artifact-reload-removed.kept.test.mjs). Moved from that file byte for byte
// but for the edits tools/layout.json lists: its prelude (exported), the setup its parts share (one function per block),
// and each setup let a part reassigns, hoisted here so the parts read it live.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write, dashboardOnFreePort, threadsFixture } from './kit.mjs';
import { cleanup, openChrome } from './chrome.mjs';
import { J, SLUG, WT, PAGE, soonIn, placed, follower } from './artifact-live.mjs';

export async function world(t, opts = {}, H) {
  const later = cleanup(t);
  const F = threadsFixture('removed-page');
  later(() => F.done());
  const dir = path.join(F.old, 'docs/devteam/project/artifacts', SLUG);
  const draft = path.join(F.old, `.worktrees/${WT}/docs/devteam/project/artifacts/${SLUG}`);
  // a version's pages, written into a folder, with `without` taken away
  const put = (into, v, without = []) => {
    const files = placed(v);
    for (const rel of without) { delete files[rel]; fs.rmSync(path.join(into, rel), { force: true }); }
    for (const [rel, text] of Object.entries(files)) write(path.join(into, rel), text);
  };
  // main changes, as a merged PR changes it
  const landed = (v, without) => {
    put(dir, v, without);
    F.g(['add', '-A', dir], F.old);
    F.g(['commit', '-qm', `artifact: ${SLUG} ${v}`], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
  };
  landed('r0');
  // before the dashboard starts: its first read lists the draft
  put(draft, 'd0');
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
  const follow = follower(p, t);
  const VIEW = `${B}/view/artifact/${SLUG}`;
  const src = () => p.ev(`document.getElementById('av-frame').getAttribute('src')`);
  // the page on the stage, from about:blank (a document of its own, its logs fresh), once its frame says
  // ready at `title` and the stage knows its fingerprint
  const open = async (url, at, title) => {
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon(`location.href === 'about:blank'`, 'about:blank');
    await p.send('Page.navigate', { url });
    await soon(`typeof TS === 'object' && TS.kind === 'artifact' && TS.at === ${J(at)} && TS.fp && (window.__titles ?? []).some((x) => x.title === ${J(title)})`, `${url}: up at ${title}`);
  };
  // the frame marked, `change` run (it says when, in the page's clock): the first ready after it is a
  // fresh frame's, at `want`, the frame's src `wantSrc`
  const changeAndSee = async (change, v, want, wantSrc) => {
    await p.ev(`(document.getElementById('av-frame').__before = 1, true)`);
    const t0 = await change();
    const got = await soonIn(p, 90000)(`__titles.find((x) => x.t > ${t0} && x.title.startsWith(${J(v)}))`, `reloaded by itself to ${v}`);
    assert.equal(got.title, want, 'reloaded at the right page');
    assert.equal(await p.ev(`document.getElementById('av-frame').__before`), undefined, 'in a fresh frame');
    assert.equal(await src(), wantSrc, "the frame's src");
  };
  const onMain = (v, without) => async () => { const t0 = await p.ev('Date.now()'); landed(v, without); return t0; };
  const MAIN = `/artifact/main/${SLUG}/`;

  // the draft's frame on page2.html, reloaded once its fingerprint changes to `fp`
  const draftFp = (fp) => p.ev(`(window.__fake.fp = ${J(fp)}, Date.now())`);
  const DRAFT = `/artifact/wt/${WT}/${SLUG}/`;
  return { later, F, dir, draft, put, landed, dash, port, B, chrome, p, soon, follow, VIEW, src, open, changeAndSee, onMain, MAIN, draftFp, DRAFT };
}
