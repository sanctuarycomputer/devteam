// The dashboard's pages: the settings page, part 3 of 3 (kit-1133): Ready to move parked and draining.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { until } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { warmChrome } from './lib/chrome-warm.mjs';
import { pagesFixture } from './lib/dashboard-pages-fixture.mjs';
const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// this file can start among a chrome shard's first (run.mjs deals by test/timings.json): Chrome's cold first
// start on a fresh runner is paid here, not by its first test (lib/chrome-warm.mjs)
before(async () => { if (canDrive) console.log(`# Chrome warm-up, ms per launch: ${(await warmChrome()).join(', ')}`); });

// The Settings page (spec §8, done-whens 3, 6 and 7): every setting under its group, the two worker
// limits set on their own rows, and Ready to move? at all times, with Check now.
test('settings page (part 3 of 3: Ready to move parked and draining, settings_all missing)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, port, size, load, onPage } = await pagesFixture(t, 'setpage', { records: false });
  const api = async (route) => { const r = await fetch(`http://127.0.0.1:${port}${route}`); assert.equal(r.status, 200, route); return r.json(); };
  // what Check now asks (kit-251): fleet status after a fetch, by POST from this page's origin
  const check = async () => { const r = await fetch(`http://127.0.0.1:${port}/api/fleet-check`, { method: 'POST', headers: { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' }, body: '{}' }); assert.equal(r.status, 200, 'POST /api/fleet-check'); return r.json(); };
  await size(1440, 900);
  await load('#overview');
  // every GET's URL in window.__gets; every POST /api/fleet-check counted in window.__checks; every POST
  // /api/owner-setting body in window.__sets; __holdFleet holds a plain GET /api/fleet until
  // __releaseFleet(); __holdCheck holds POST /api/fleet-check until __releaseCheck(body) answers it with
  // that body; __failCheck answers it 500 with an error; __refuseCheck answers it 403, as the gateway
  // answers a view session's POST (kit-250); __noList answers every GET /api/data without settings_all,
  // as an older server does
  await p.ev(`(() => {
    window.__gets = []; window.__checks = 0; window.__sets = []; window.__holdFleet = false; window.__holdCheck = false; window.__failCheck = false; window.__refuseCheck = false; window.__noList = false;
    const real = window.fetch;
    const json = (body, status) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    window.fetch = (u, o) => {
      const url = String(u);
      if (!o || !o.method || o.method === 'GET') window.__gets.push(url);
      if (url === '/api/owner-setting' && o && o.method === 'POST') window.__sets.push(JSON.parse(o.body));
      const isCheck = url === '/api/fleet-check' && o && o.method === 'POST';
      if (isCheck) window.__checks += 1;
      if (url === '/api/data' && window.__noList) return real(u, o).then(async (r) => { const d = await r.json(); delete d.settings_all; return json(d, r.status); });
      if (url === '/api/fleet' && window.__holdFleet) return new Promise((res) => { window.__releaseFleet = () => res(real(u, o)); });
      if (isCheck && window.__refuseCheck) return Promise.resolve(json({ error: 'a view session changes nothing' }, 403));
      if (isCheck && window.__failCheck) return Promise.resolve(json({ error: 'origin unreachable' }, 500));
      if (isCheck && window.__holdCheck) return new Promise((res) => { window.__releaseCheck = (body) => res(json(body, 200)); });
      return real(u, o);
    };
  })()`);
  const S = '#settings';
  await p.ev("location.hash = '#settings'");
  await onPage('settings');
  await until(() => p.ev(`!!document.querySelector('${S} [data-setting="max_active_tickets"]')`), 'the Settings rows');
  // arriving fetches and checks again, as Check did: by POST, never a GET that fetches (kit-251)
  await until(() => p.ev('window.__checks >= 1'), 'a check (POST /api/fleet-check) on arriving');
  assert.equal(await p.ev("window.__gets.some((u) => u.startsWith('/api/fleet?'))"), false, 'no GET of /api/fleet with a query');
  // no Fleet section; the switch stays in the sidebar
  assert.equal(await p.ev(`!!document.querySelector('${S} .fleet-switch')`), false, 'no fleet switch on Settings');
  assert.equal(await p.ev(`[...document.querySelectorAll('${S} .sec .lbl')].some((l) => /^fleet$/i.test(l.textContent.trim()))`), false, 'no Fleet section');
  await until(() => p.ev(`!!document.querySelector('${S} .ready-card') && !FLEET.busy && !!FLEET.data`), 'Ready to move? on a running fleet, checked');

  // the fleet parked: Ready to move? with each blocker and Check now, after a check
  assert.equal(await p.ev("fetch('/api/fleet', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'park' }) }).then((r) => r.status)"), 200, 'parked');
  await until(() => p.ev("DATA.fleet && DATA.fleet.mode === 'park'"), 'the data says parked');
  await p.ev("location.hash = '#overview'");
  await onPage('overview');
  // a loadFleet() already in flight on arrival: the check still follows
  await p.ev("window.__gets = []; window.__checks = 0; window.__holdFleet = true; window.__releaseFleet = null; FLEET.busy = false; void loadFleet(); true");
  await until(() => p.ev("typeof window.__releaseFleet === 'function' && FLEET.busy"), 'a plain loadFleet in flight');
  await p.ev("location.hash = '#settings'");
  await onPage('settings');
  await p.ev('window.__holdFleet = false; window.__releaseFleet()');
  await until(() => p.ev('window.__checks >= 1'), 'a check after the read in flight');
  await until(() => p.ev(`!!document.querySelector('${S} .ready-card')`), 'Ready to move? while parked');
  const st = await check();
  assert.ok(Array.isArray(st.blockers), 'fleet status');
  await until(async () => {
    const got = JSON.parse(await p.ev(`JSON.stringify([...document.querySelectorAll('${S} .ready-card .ready-blocker')].map((r) => r.textContent.trim()))`));
    return JSON.stringify(got) === JSON.stringify(st.blockers);
  }, 'each /api/fleet blocker as a row');
  const card = await p.ev(`(() => { const c = document.querySelector('${S} .ready-card'); return { first: c === document.querySelector('${S}').firstElementChild, head: c.querySelector('.card-head').textContent, buttons: c.querySelectorAll('button').length }; })()`);
  assert.ok(card.first, 'Ready to move? first');
  assert.match(card.head, /Ready to move\?/);
  assert.equal(card.buttons, 1, 'one button in Ready to move?: Check now');
  assert.equal(await p.ev(`document.querySelector('${S} .ready-card button').textContent`), 'Check now');

  // the fleet drained: the card still shows, with its blockers
  for (const op of ['resume', 'drain']) assert.equal(await p.ev(`fetch('/api/fleet', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: '${op}' }) }).then((r) => r.status)`), 200, op);
  await until(() => p.ev("DATA.fleet && DATA.fleet.mode === 'drain'"), 'the data says draining');
  await p.click(`${S} .ready-card [data-checknow]`);
  await until(() => p.ev(`/^Held/.test(document.querySelector('${S} .ready-card .rowline')?.textContent ?? '') && /drain/.test(document.querySelector('${S} .ready-card .rowline').textContent) && !FLEET.busy`), 'Ready to move? while draining');
  const st2 = await check();
  await until(async () => (await p.ev(`JSON.stringify([...document.querySelectorAll('${S} .ready-card .ready-blocker')].map((r) => r.textContent.trim()))`)) === JSON.stringify(st2.blockers), 'each blocker as a row while draining');

  // settings_all missing: the limits and the card still draw, and a flash says the list can't be read.
  // Every read of /api/data comes without the list from here on, as from an older server, and the test
  // waits on the flash itself: a DATA changed by hand lasted only until the page's next read (its 10 s
  // poll), which drew the list again and rightly cleared the flash (kit-1803, CI 49345367706)
  const unread = `flashState().list().find((x) => x.key === 'settings-unread')?.text ?? ''`;
  await p.ev('FLEET.busy = true; window.__noList = true; load({ force: true }).then(() => true)');
  await until(async () => /settings list can't be read/.test(await p.ev(unread)), "a flash says the list can't be read");
  assert.ok(await p.ev(`!!document.querySelector('${S} [data-setting="max_active_tickets"] .limit') && !!document.querySelector('${S} [data-setting="max_active_per_component"] .limit')`), 'the limits still draw');
  assert.ok(await p.ev(`!!document.querySelector('${S} .ready-card')`), 'the card still draws');
  assert.equal(await p.ev(`document.querySelectorAll('${S} .set-row').length`), 2, 'only the limits');
  // the next read (the poll's) still has no list: the flash stays
  await p.ev('load({ force: true }).then(() => true)');
  await until(() => p.ev('HELD === null'), 'the next read drawn');
  assert.match(await p.ev(unread), /settings list can't be read/, 'the flash stays after the next read');
  await p.ev('FLEET.busy = false');
});
