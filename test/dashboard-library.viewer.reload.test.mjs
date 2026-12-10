import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import './lib/chrome.mjs';
import { BAR, CHROME, FILE, VERS, frameIs, oneChrome, putFiles, shown, soonIn, versFiles, versOn } from './lib/dashboard-library-fixture.mjs';

// the file's one Chrome closes when the file ends
after(() => FILE.chrome?.close());

test('a viewer tab guesses no kind', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, at } = await versOn(t);
  await p.send('Page.navigate', { url: `${at}/view/artifact/${VERS}` });
  await soonIn(p, 30000)("document.documentElement.classList.contains('viewer') && typeof TS === 'object' && TS.kind === 'artifact' && TS.ready", 'the viewer tab, its lens ready');
  assert.deepEqual(await p.ev(`[${shown('av-kind')}, document.getElementById('av-where').textContent]`), [false, 'Landed on main'], 'no kind badge: a viewer tab has no Library row to read it from');
});

test('a tree opened by a link is the published version', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, go, made } = await versOn(t);
  const mid = made.versions[2];
  await go('#library');
  await p.ev(`showArtifact(${JSON.stringify(VERS)}, ${JSON.stringify(mid.at)})`);
  await soon(frameIs(`/artifact/tree/${mid.tree}/${VERS}/`), 'the tree in the frame');
  const b = await p.ev(BAR);
  assert.deepEqual([b.where, b.note, b.reload], ['the published version', null, true], 'no read-only note: read-only is the picked state');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

// On main: a newer version loads by itself, as a draft's does (kit-106), and the pill is never
// outlined (kit-750, ruling A1, which supersedes kit-206's outline for main).
test('Reload: main loads a newer version by itself, and the pill is never outlined', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, go, made } = await versOn(t);
  // the legacy head (kit-273): the old head loaded cold lands on its p over #library, in place
  await go(`#artifact/main/${VERS}`);
  await soon(`${frameIs(`/artifact/main/${VERS}/`)} && /^[0-9a-f]{64}$/.test(TS.fp ?? '')`, "main's version in the viewer, with its fingerprint");
  const nav = await p.send('Page.getNavigationHistory');
  assert.deepEqual([await p.ev('location.hash'), nav.entries[nav.currentIndex - 1]?.url, nav.entries.length - 1 - nav.currentIndex], [`#library?p=${encodeURIComponent(`artifact/main/${VERS}`)}`, 'about:blank', 0], "the old head, loaded cold, lands on #library?p= in its own entry: the one before it go's about:blank, none from the rewrite");
  const button = () => p.ev("(() => { const b = document.getElementById('av-reload'), s = getComputedStyle(b); return { stale: b.classList.contains('stale'), style: s.outlineStyle, h: b.getBoundingClientRect().height }; })()");
  assert.equal((await button()).stale, false, 'nothing newer at open');
  const fp0 = await p.ev('TS.fp');
  // the frame as loaded now, marked by a property (avFreshFrame's clone copies attributes, not that):
  // a reload puts a fresh frame in its place; and
  // whether the pill was ever outlined from here on
  await p.ev("(() => { document.getElementById('av-frame').__before = true; window.__wasStale = false; const b = document.getElementById('av-reload'); new MutationObserver(() => { if (b.classList.contains('stale')) window.__wasStale = true; }).observe(b, { attributes: true }); return true; })()");
  // main changes as versProject made it: a fourth commit (pushed too where the project has an origin, which mainRef reads first)
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: made.root, encoding: 'utf8' }).trim();
  const dir = path.join(made.root, 'docs/devteam/project/artifacts', VERS);
  putFiles(dir, versFiles(4));
  git('add', '-A', dir);
  git('commit', '-qm', `${VERS} v4`);
  if (git('remote').split('\n').includes('origin')) git('push', '-q', 'origin', 'HEAD:main');
  await soonIn(p, 60000)(`(() => { const f = document.getElementById('av-frame'); return !!f && !f.__before && ${frameIs(`/artifact/main/${VERS}/`)} && TS.fp !== ${JSON.stringify(fp0)} && TS.fp === TS.fpNow; })()`, 'the frame loaded again by itself once a newer fingerprint is seen');
  const b = await button();
  assert.deepEqual([b.stale, b.style, b.h], [false, 'none', 20], 'no outline, on the 20px pill');
  assert.equal(await p.ev('window.__wasStale'), false, 'the pill was never outlined');
  assert.equal(await p.ev("getComputedStyle(document.getElementById('av-reload')).borderTopWidth"), '1px', 'the pill\'s border width');
  assert.deepEqual(await p.ev('window.__errors'), []);
});

// Last in the file (kit-925): every test before this one ran in the file's one Chrome and left none of its
// tabs open; and an origin an earlier page used starts with nothing in its storage. Run alone (a name
// pattern), no test ran before it, and the first two hold trivially.
test('one Chrome for the file: no tab left behind, and an origin used before starts empty (kit-925)', { ...CHROME, timeout: 300000 }, oneChrome);
