// Settings' Ready to move? when home's origin can't be reached (kit-341): the check (POST
// /api/fleet-check) answers 502 with only an error, so a page with nothing drawn yet reads fleet
// status plainly (GET /api/fleet) and shows its blockers under the error, as it does for a refused
// check (ruling m-20261116-095757248: Ready to move? at all times, each blocker). Over an answer
// already drawn, a failed check reads nothing and the old answer stays, marked old.
// Run: node --test test/settings-fleet-offline.test.mjs (needs Chrome and Node 22)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PORTS, dashboardOnFreePort, fleetFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// each wait gives up at 30 s, inside CI's per-file watchdog (fitted from this file's time, 120 s at least), so a wait
// that sticks is named in the log rather than the file timing out with nothing said
async function until(f, what = 'the condition') {
  for (let i = 0; i < 300; i++) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); }
  assert.fail(`timed out after 30 s waiting for ${what}`);
}

test('Settings with home\'s origin gone: the check fails, the card shows the plain read\'s blockers under the error', { skip: SKIP, timeout: 600000 }, async (t) => {
  const F = fleetFixture('setoffline');
  const later = cleanup(t);
  later(() => F.done());
  // home's origin gone: every fetch from it fails at once
  F.g(['remote', 'set-url', 'origin', path.join(F.base, 'gone.git')], F.old);
  fs.mkdirSync(F.home, { recursive: true });
  const env = { ...F.env({}), HOME: F.home, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3) };
  const { dash, port } = await dashboardOnFreePort(F.old, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview` });
  await until(() => p.ev("location.protocol === 'http:' && !!document.querySelector('main') && !document.querySelector('main.waiting') && typeof loadFleet === 'function'").catch(() => false), 'the dashboard drawn');

  // what the server says, asked directly: the check fails with only an error; the plain read has blockers
  const own = { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' };
  const check = await fetch(`http://127.0.0.1:${port}/api/fleet-check`, { method: 'POST', headers: own, body: '{}' });
  assert.equal(check.status, 502, 'the check, with home\'s origin gone');
  assert.match((await check.json()).error, /^home: could not fetch origin: /);
  const plain = await (await fetch(`http://127.0.0.1:${port}/api/fleet`)).json();
  assert.ok(plain.blockers.length > 0 && plain.blockers.some((b) => /neither parked nor drained/.test(b)), `a running fleet's plain read has blockers: ${JSON.stringify(plain.blockers)}`);

  // every GET of /api/fleet and every check counted; __failFleet answers the plain read 500, __throwFleet rejects it
  await p.ev(`(() => {
    window.__fleetGets = 0; window.__checks = 0; window.__failFleet = false; window.__throwFleet = false;
    const real = window.fetch;
    window.fetch = (u, o) => {
      const url = String(u);
      if (url === '/api/fleet-check' && o && o.method === 'POST') window.__checks += 1;
      if (url === '/api/fleet' && (!o || !o.method || o.method === 'GET')) {
        window.__fleetGets += 1;
        if (window.__throwFleet) return Promise.reject(new TypeError('Failed to fetch'));
        if (window.__failFleet) return Promise.resolve(new Response(JSON.stringify({ error: 'the read failed' }), { status: 500, headers: { 'content-type': 'application/json' } }));
      }
      return real(u, o);
    };
  })()`);
  const S = '#settings';
  // Check now pressed once it has held still (the Couldn't check and plain-read flashes come and go above the page,
  // which moves it) and until a check is posted: a click on the place it just left posts nothing
  const checkNow = async () => {
    for (let i = 0; i < 3; i++) {
      await until(() => p.ev(`!FLEET.busy && document.querySelector('${S} .ready-card [data-checknow]')?.disabled === false`), 'Check now ready');
      const n = await p.ev('window.__checks');
      await until(() => p.ev(`(() => { const b = document.querySelector('${S} .ready-card [data-checknow]'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const at = [r.left, r.top].join(); const still = window.__at === at; window.__at = at; const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); window.__hit = [at, e ? e.outerHTML.slice(0, 120) : null, innerHeight, scrollY]; return still && !!e && b.contains(e); })()`), 'Check now still').catch(async (x) => { throw new Error(`${x.message}: ${await p.ev('JSON.stringify(window.__hit)')}`); });
      await p.click(`${S} .ready-card [data-checknow]`);
      for (let w = 0; w < 20; w++) { if (await p.ev(`window.__checks > ${n}`)) return; await new Promise((r) => setTimeout(r, 100)); }
    }
    assert.fail('Check now posted no check in three presses');
  };
  const blockers = () => p.ev(`JSON.stringify([...document.querySelectorAll('${S} .ready-card .ready-blocker')].map((r) => r.textContent.trim()))`);
  const err = () => p.ev(`['fleet-check', 'fleet-plain'].map((k) => flashState().list().find((x) => x.key === k)?.text).filter(Boolean).map((x, i, a) => (i < a.length - 1 ? x.replace(/\\.?$/, '.') : x)).join(' ')`);
  const badge = () => p.ev(`document.querySelector('${S} .ready-card .card-head .badge')?.textContent ?? null`);

  // C1: arriving checks; the check fails with nothing drawn, so the page reads plainly and draws its blockers under the error
  await p.ev("location.hash = '#settings'");
  await until(() => p.ev(`window.__checks >= 1 && !FLEET.busy && flashState().list().some((x) => x.key === 'fleet-check')`), 'the arrival check answered and drawn');
  assert.match(await err(), /^Couldn't check: home: could not fetch origin: .*; what its sessions pushed is unchecked\. Run git fetch origin in a terminal to see why, then check again\. What shows is a plain read, not checked against origin\.$/, 'the error, and that what shows is a plain read');
  assert.equal(await p.ev('window.__fleetGets'), 1, 'one plain read after the failed check');
  await until(async () => (await blockers()) === JSON.stringify(plain.blockers), `the plain read's blockers on the card (have ${await blockers()})`);
  assert.match(await badge(), /^last check failed; this is from \S/, 'the badge says the check failed');

  // C2: Check now again, still offline, with an answer drawn: no read, the answer stays, marked old
  await p.ev('window.__fleetGets = 0; window.__checks = 0; true');
  await checkNow();
  await until(() => p.ev(`window.__checks === 1 && !FLEET.busy && document.querySelector('${S} .ready-card [data-checknow]')?.disabled === false`), 'the second check answered');
  assert.equal(await p.ev('window.__fleetGets'), 0, 'no plain read over an answer already drawn');
  assert.match(await err(), /^Couldn't check: home: could not fetch origin: /, 'the check\'s error');
  assert.doesNotMatch(await err(), /plain read/, 'not said to be a plain read: nothing was read');
  assert.equal(await blockers(), JSON.stringify(plain.blockers), 'the drawn blockers stay');
  assert.match(await badge(), /^last check failed; this is from \S/, 'marked old');

  // C2b (final-1 F1): a good check, then a failed one: no read, the checked answer stays, marked old
  F.g(['remote', 'set-url', 'origin', F.org], F.old);
  await p.ev('FLEET.data = null; FLEET.error = null; true');
  await checkNow();
  await until(() => p.ev(`!FLEET.busy && !!FLEET.data && !FLEET.error && document.querySelector('${S} .ready-card [data-checknow]')?.disabled === false`), 'a good check with origin back');
  const checked = await blockers();
  assert.ok(JSON.parse(checked).length > 0, `the good check's blockers drawn: ${checked}`);
  assert.match(await badge(), /^(not )?ready to move$/, 'a good check: not marked old');
  F.g(['remote', 'set-url', 'origin', path.join(F.base, 'gone.git')], F.old);
  await p.ev('window.__fleetGets = 0; window.__checks = 0; true');
  await checkNow();
  await until(() => p.ev(`window.__checks === 1 && !FLEET.busy && !!FLEET.error && document.querySelector('${S} .ready-card [data-checknow]')?.disabled === false`), 'the failed check after the good one');
  assert.equal(await p.ev('window.__fleetGets'), 0, 'no plain read over a checked answer');
  assert.equal(await blockers(), checked, 'the checked blockers stay');
  assert.doesNotMatch(await err(), /plain read/, 'not said to be a plain read');
  assert.match(await badge(), /^last check failed; this is from \S/, 'marked old');

  // C3: nothing drawn and the plain read fails too: the check's error, no blockers, nothing thrown
  await p.ev('window.__errors = []; window.addEventListener("unhandledrejection", (e) => window.__errors.push(String(e.reason))); window.addEventListener("error", (e) => window.__errors.push(String(e.message))); true');
  await p.ev('FLEET.data = null; FLEET.error = null; window.__fleetGets = 0; window.__checks = 0; window.__failFleet = true; true');
  await checkNow();
  await until(() => p.ev(`window.__checks === 1 && window.__fleetGets === 1 && !FLEET.busy && document.querySelector('${S} .ready-card [data-checknow]')?.disabled === false`), 'the check and the failed read answered');
  assert.match(await err(), /^Couldn't check: home: could not fetch origin: /, 'the check\'s error, not the read\'s');
  assert.doesNotMatch(await err(), /the read failed|plain read/, 'the read\'s failure does not replace it');
  assert.equal(await blockers(), '[]', 'no blockers: nothing was read');
  assert.equal(await p.ev('FLEET.data'), null, 'no data');
  // and a read whose fetch rejects (the network): the same
  await p.ev('FLEET.data = null; FLEET.error = null; window.__fleetGets = 0; window.__checks = 0; window.__failFleet = false; window.__throwFleet = true; true');
  await checkNow();
  await until(() => p.ev(`window.__checks === 1 && window.__fleetGets === 1 && !FLEET.busy && document.querySelector('${S} .ready-card [data-checknow]')?.disabled === false`), 'the check and the rejected read answered');
  assert.match(await err(), /^Couldn't check: home: could not fetch origin: /, 'the check\'s error, not the rejection\'s');
  assert.doesNotMatch(await err(), /Failed to fetch|plain read/, 'the rejection does not replace it');
  assert.equal(await blockers(), '[]', 'no blockers: nothing was read');
  assert.deepEqual(JSON.parse(await p.ev('JSON.stringify(window.__errors)')), [], 'nothing thrown');
});
