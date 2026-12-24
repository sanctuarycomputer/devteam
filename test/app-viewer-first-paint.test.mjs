// A viewer tab draws the viewer, never the dashboard first (kit-1954). /view/artifact/<id> and /view/preview/<name>
// are served the dashboard's own page; on the old page its one script marks the tab a viewer before the browser
// draws, and in the app a script in the export, ahead of the shell's markup, does (page.tsx). From the document's
// start a frame loop records each frame the dashboard (.app) is drawn in, and the first the viewer's stage is.
//   V1 /view/artifact/<id>: the stage drawn, and the dashboard in no frame before it or since
//   V2 /view/preview/<name>: the same, across the viewer's own reload (a relay its ask opened)
//   V3 /: the dashboard drawn, no viewer mark, the stage hidden: the other routes as before
//   V4 the app's mark tests the path with viewerOf's own pattern (no Chrome needed)
//   V5 the mark, run for the root and for /next, marks exactly the viewer paths appPath and viewerOf name (no Chrome)
// Runs on the page the kit's CLI serves: the old page in the kit, the built app in the tree (the parity run, or
// node test/split/apps-try.mjs test/app-viewer-first-paint.test.mjs). V1-V3 are skipped where Chrome can't be driven.
// Ports: +0/+1..25 lib/kit.mjs's; +62..79 the dashboard's preview relays (DEVTEAM_RELAY_PORTS)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORTS, dashboardOnFreePort, threadsFixture } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { cleanup, fakeApp, landArtifact, soonIn, VIEWER_MOCK } from './lib/dashboard-page.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const RELAY_ENV = { DEVTEAM_RELAY_PORTS: `${PORTS + 62}-${PORTS + 79}` };
// From the document's start, in sessionStorage so a reload of the tab adds to it: the frames the dashboard was drawn
// in (a box with a size, not visibility: hidden), and when the stage was first drawn and the tab first marked
const FRAMES = `(() => { if (window !== top) return; const k = '__firstPaint';
  const r = (() => { try { return JSON.parse(sessionStorage.getItem(k)) ?? { app: 0, loads: 0, stage: null, mark: null, err: [] }; } catch { return { app: 0, loads: 0, stage: null, mark: null, err: [] }; } })();
  r.loads++;
  // what React says of the hydration, in a production build a console.error or an uncaught error naming its code
  const err = (s) => { if (r.err.length < 20) r.err.push(String(s).slice(0, 300)); save(); };
  addEventListener('error', (e) => err(e.message));
  const ce = console.error; console.error = (...a) => { err(a.map(String).join(' ')); return ce.apply(console, a); };
  const drawn = (e) => { if (!e) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const save = () => { try { sessionStorage.setItem(k, JSON.stringify(r)); } catch {} };
  const t = () => {
    if (r.mark === null && document.documentElement.classList.contains('viewer')) r.mark = r.loads;
    if (drawn(document.querySelector('.app'))) r.app++;
    if (r.stage === null && drawn(document.getElementById('artifact-view'))) r.stage = r.loads;
    save();
    requestAnimationFrame(t);
  };
  save();
  requestAnimationFrame(t);
})();`;
const READ = "JSON.parse(sessionStorage.getItem('__firstPaint'))";

test('a viewer tab draws the viewer, never the dashboard first (kit-1954)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const later = cleanup(t);
  const F = threadsFixture('app-viewer-first-paint');
  later(() => F.done());
  landArtifact(F, 'viewer-mock', VIEWER_MOCK);
  const app = await fakeApp();
  later(() => app.close());
  const name = /preview (\S+) /.exec(F.sup(['preview', String(app.port), '--label', 'First paint']))[1];
  const { dash, port } = await dashboardOnFreePort(F.old, F.env(RELAY_ENV));
  later(() => dash.stop());
  const B = `http://127.0.0.1:${port}`;
  const chrome = await openChrome();
  later(() => chrome.close());
  const tab = async (url) => {
    const p = await chrome.newPage();
    later(() => p.close());
    await p.send('Page.enable');
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: FRAMES });
    await p.send('Page.navigate', { url });
    return { p, soon: soonIn(p, 30000, () => dash.out()) };
  };

  for (const [id, route] of [['V1', '/view/artifact/viewer-mock'], ['V2', `/view/preview/${name}`]]) {
    await t.test(`${id} ${route}: the viewer, and the dashboard in no frame`, async (t) => {
      const { p, soon } = await tab(`${B}${route}`);
      // the old page draws the dashboard for a frame or two before its one script has run (kit-1954's spec): it is
      // retired at the cutover and left as it is; the app's export is what this holds
      if (!(await soon(`document.readyState !== 'loading' && [!!document.querySelector('script[src*="/_next/"]')]`, `${id} the page read`))[0]) return void t.skip('the old page: kit-1954 holds the app only');
      await soon(`(${READ})?.stage !== null && document.documentElement.classList.contains('viewer')`, `${id} the stage drawn`);
      // a few frames more, so a dashboard drawn just after the stage would count too
      await p.ev('new Promise((r) => { let n = 10; const f = () => (--n ? requestAnimationFrame(f) : r(true)); requestAnimationFrame(f); })');
      const r = await p.ev(READ);
      assert.equal(r.app, 0, `${id} the dashboard was drawn in ${r.app} frame(s) of ${r.loads} load(s) before or beside the viewer`);
      // the class on <html> the server didn't send: no hydration error (React's #418/#425 and its words)
      assert.deepEqual(r.err.filter((e) => /hydrat|react\.dev\/errors\/4(18|23|25)|Minified React error #4(18|23|25)/i.test(e)), [], `${id} no hydration error`);
    });
  }

  await t.test('V3 /: the dashboard drawn, no viewer mark, the stage hidden', async () => {
    const { p, soon } = await tab(`${B}/`);
    await soon(`(${READ})?.app > 0`, 'V3 the dashboard drawn');
    assert.deepEqual(await p.ev(`[document.documentElement.classList.contains('viewer'), (${READ}).mark, (${READ}).stage]`), [false, null, null], 'V3 no viewer');
  });
});

// The mark's source, read from page.tsx: no Chrome needed, so these run wherever the suite does.
const PAGE = () => cliRead(fs.readFileSync, fs, path.join(ROOT, 'apps/dashboard/src/app/page.tsx'), 'utf8');

test("V4 the app's mark tests the path with viewerOf's own pattern", () => {
  const own = /const m = (\/\^.*\$\/)\.exec\(pathname\);/.exec(cliRead(fs.readFileSync, fs, path.join(ROOT, 'apps/dashboard/src/lib/shell-page.ts'), 'utf8'))?.[1];
  assert.ok(own, "viewerOf's pattern read");
  // the mark is a template literal: each \ in the pattern is written \\ there
  assert.ok(PAGE().includes(`if(${own.replaceAll('\\', '\\\\')}.test(p))document.documentElement.classList.add('viewer')`), "V4 page.tsx's mark carries viewerOf's pattern");
});

// The mark as the export holds it, for a base path: page.tsx's template with the base put in, run against a path.
// What it should do is appPath's rule (shared/paths.ts: the base and a slash stripped, a path outside the base as it is)
// and then viewerOf's (lib/shell-page.ts): the alpha at /next is the one build with a base.
test('V5 the mark strips the base path as appPath does, and marks only a viewer path', () => {
  const tpl = /const VIEWER_MARK = `([^`]*)`;/.exec(PAGE())?.[1];
  assert.ok(tpl && tpl.split('${JSON.stringify(BASE)}').length === 2, 'V5 the mark read, its base put in once');
  const marks = (base, pathname) => {
    const added = [];
    const src = tpl.replace('${JSON.stringify(BASE)}', JSON.stringify(base)).replaceAll('\\\\', '\\');
    new Function('location', 'document', src)({ pathname }, { documentElement: { classList: { add: (c) => added.push(c) } } });
    return added.join(' ');
  };
  const CASES = {
    '': { '/view/artifact/viewer-mock': true, '/view/preview/cool-tiger2': true, '/': false, '/view/canvas/x': false, '/view/artifact/Bad_Id': false, '/view/artifact/x/': false, '/view/artifact/x/y': false, '/next/view/artifact/x': false },
    '/next': { '/next/view/artifact/viewer-mock': true, '/next/view/preview/cool-tiger2': true, '/view/artifact/x': true, '/next': false, '/next/': false, '/next/view/canvas/x': false, '/nextish/view/artifact/x': false, '/next/next/view/artifact/x': false },
  };
  const got = {};
  for (const [base, paths] of Object.entries(CASES)) for (const p of Object.keys(paths)) (got[base] ??= {})[p] = marks(base, p) === 'viewer';
  assert.deepEqual(got, CASES, 'V5 marked exactly the viewer paths, for each base');
});
