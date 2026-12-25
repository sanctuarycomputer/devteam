// kit-1207: D10 of browser-dialogs.test.mjs on a daemon of its own, started with the two test hooks
// (DEVTEAM_TEST_BROWSER_LOAD_MS, DEVTEAM_TEST_BROWSER_CDP_MS) so its open and snapshot time out in seconds.
// A page's JS dialogs (kit-329): alert, confirm, prompt and beforeunload are answered by the daemon
// with the stated defaults (alert OK, confirm Cancel, prompt Cancel, beforeunload Leave), so neither
// the verbs nor the live view's frames stop behind one, and the verb that was running names each
// dialog it answered. Each check is the spec's (docs/devteam/project/tickets/kit-329-browser-js-dialogs/
// spec.md, home), named by its id. The fixture pages are its fixture's own server's, allowed beside the
// shared fixture site's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { a, ok } from './lib/browser-view-fixture.mjs';
import { dsite, dialogsFile, allow, timed } from './lib/browser-dialogs-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// CI's Node 22 and 24 jobs have Chrome: there the file must run, never skip.
const mustRun = !!process.env.CI && Number(process.versions.node.split('.')[0]) >= 22;
const skip = canDrive ? false : 'needs Chrome and Node 22+';
const opts = { skip, timeout: 120000 };
if (mustRun && !canDrive) test('Chrome is needed on CI\'s Node 22+', () => assert.fail('Chrome is needed on CI\'s Node 22+: this file must run there, not skip'));
dialogsFile();

// kit-1207: bounded's timer never holds the process: alone in this file, a held 45 s timer kept the file
// open ~37 s after its last hook (CI run 47342960195: 38.3 s outside the test on Node 22 and 24).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms).unref());
// browser <args> within ms, else null (the CLI is left to its own 90 s kill)
const bounded = (args, ms) => Promise.race([timed(args), sleep(ms).then(() => null)]);

test('D10 on a page alerting without end, each verb answers on its own timeout and the daemon stays answerable', { ...opts, timeout: 150000 }, async () => {
  await allow({ DEVTEAM_TEST_BROWSER_LOAD_MS: '3000', DEVTEAM_TEST_BROWSER_CDP_MS: '5000' });
  try {
    const o = await bounded(['open', `${dsite.origin}/loop`], 45000);
    assert.ok(o, 'open answered within 45 s');
    const s = await bounded(['snapshot'], 45000);
    assert.ok(s, 'snapshot answered within 45 s');
    const st = await bounded(['status'], 5000);
    assert.ok(st, 'status answered within 5 s');
    assert.equal(st.status, 0, st.err || st.out);
    assert.ok(st.out.split('\n').filter((l) => l.startsWith("the page's alert said")).length <= 5, st.out);
  } finally { await ok(a, ['stop']); }
  // ruling d-20261204-075133774 A1: the defaults stay 30 s, read only through browserHook
  const SRC = cliRead(fs.readFileSync, fs, path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
  const fn = (name) => { const at = SRC.search(new RegExp(`^(async )?function ${name}\\(`, 'm')); assert.ok(at >= 0, `no function ${name}`); return SRC.slice(at, SRC.indexOf('\n}\n', at) + 2); };
  const load = fn('browserLoad'), cdp = fn('cdpBrowser');
  assert.ok(load.includes("browserHook('DEVTEAM_TEST_BROWSER_LOAD_MS', 30000)"), 'browserLoad reads its 30 s through browserHook');
  assert.equal(load.split('30000').length - 1, 1, 'browserLoad holds no other 30000');
  assert.ok(cdp.includes("browserHook('DEVTEAM_TEST_BROWSER_CDP_MS', 30000)"), 'cdpBrowser reads its 30 s through browserHook');
  assert.equal(cdp.split('30000').length - 1, 2, "cdpBrowser holds no other 30000 but Browser.getVersion's start bound");
  assert.ok(cdp.includes("cdp.send('Browser.getVersion', {}, undefined, 30000)"), "Browser.getVersion keeps 30 s for Chrome's start");
});
