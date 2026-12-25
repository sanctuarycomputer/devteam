// The dashboard's pages: the settings page (split from test/dashboard-pages.test.mjs, kit-226), parts 1 and 2 of 3 (kit-1133).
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
test('settings page (part 1 of 3: Ready to move on a running fleet, Check now held, failed and refused)', { skip: SKIP, timeout: 600000 }, async (t) => {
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
  // answers a view session's POST (kit-250)
  await p.ev(`(() => {
    window.__gets = []; window.__checks = 0; window.__sets = []; window.__holdFleet = false; window.__holdCheck = false; window.__failCheck = false; window.__refuseCheck = false;
    const real = window.fetch;
    const json = (body, status) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    window.fetch = (u, o) => {
      const url = String(u);
      if (!o || !o.method || o.method === 'GET') window.__gets.push(url);
      if (url === '/api/owner-setting' && o && o.method === 'POST') window.__sets.push(JSON.parse(o.body));
      const isCheck = url === '/api/fleet-check' && o && o.method === 'POST';
      if (isCheck) window.__checks += 1;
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
  // Ready to move? at all times (ruling m-20261116-095757248, done-when 3 as amended): on a running
  // fleet too, ready or not, each blocker and the parity, from /api/fleet
  const blockers = () => p.ev(`JSON.stringify([...document.querySelectorAll('${S} .ready-card .ready-blocker')].map((r) => r.textContent.trim()))`);
  const badge = () => p.ev(`document.querySelector('${S} .ready-card .card-head .badge')?.textContent ?? null`);
  const checkBtn = `${S} .ready-card [data-checknow]`;
  // a flash bar sliding in moves the page: Check now is pressed once it holds still
  const clickCheck = async () => { let was = null, n = 0; await until(async () => { const r = await p.ev(`JSON.stringify(document.querySelector('${checkBtn}').getBoundingClientRect())`); n = r === was ? n + 1 : 0; was = r; await new Promise((x) => setTimeout(x, 100)); return n >= 3; }, 'Check now at rest'); await p.click(checkBtn); };
  await until(() => p.ev(`!!document.querySelector('${S} .ready-card') && !FLEET.busy && !!FLEET.data`), 'Ready to move? on a running fleet, checked');
  const st0 = await api('/api/fleet');
  assert.ok(Array.isArray(st0.blockers), 'fleet status');
  await until(async () => JSON.stringify(JSON.parse(await blockers())) === JSON.stringify(st0.blockers), 'each blocker as a row on a running fleet');
  assert.equal(await badge(), st0.ready ? 'ready to move' : 'not ready to move', 'ready or not on a running fleet');
  if (st0.parity) assert.equal(await p.ev(`[...document.querySelectorAll('${S} .ready-card code')].map((c) => c.textContent).join()`), st0.parity.hash, 'the parity hash');
  assert.equal(await p.ev(`document.querySelector('${checkBtn}')?.textContent ?? null`), 'Check now', 'Check now in the card');

  // Check now: one POST /api/fleet-check, the button disabled while it is out, then the fresh answer
  await p.ev("window.__gets = []; window.__checks = 0; window.__holdCheck = true; window.__releaseCheck = null; true");
  await p.click(checkBtn);
  await until(() => p.ev("typeof window.__releaseCheck === 'function'"), 'the Check now request out');
  await until(() => p.ev(`document.querySelector('${checkBtn}')?.disabled === true`), 'Check now disabled while out');
  const fresh = { ready: false, blockers: ['a fresh blocker from Check now'], parity: { hash: 'f00dcafe' } };
  await p.ev(`window.__holdCheck = false; window.__releaseCheck(${JSON.stringify(fresh)}); true`);
  await until(async () => (await blockers()) === JSON.stringify(fresh.blockers), 'the card shows the fresh answer');
  assert.equal(await badge(), 'not ready to move');
  assert.match(await p.ev(`document.querySelector('${S} .ready-card').textContent`), /f00dcafe/, 'the fresh parity');
  await until(() => p.ev(`document.querySelector('${checkBtn}')?.disabled === false`), 'Check now enabled again');
  assert.equal(await p.ev('window.__checks'), 1, 'exactly one check');
  assert.deepEqual(JSON.parse(await p.ev("JSON.stringify(window.__gets.filter((u) => u.startsWith('/api/fleet')))")), [], 'and no GET of /api/fleet');
  assert.ok(await p.ev(`document.activeElement === document.querySelector('${checkBtn}')`), 'focus back on Check now once its check ends');

  // the owner moves on while a check is out: focus stays where they put it (final-2 F2-2)
  const elsewhere = `${S} [data-limit-none="max_active_tickets"]`;
  await p.ev("window.__holdCheck = true; window.__releaseCheck = null; true");
  await p.click(checkBtn);
  await until(() => p.ev("typeof window.__releaseCheck === 'function'"), 'a second Check now out');
  await p.ev(`document.querySelector('${elsewhere}').focus()`);
  const ready = { ready: true, blockers: [], parity: { hash: 'beefcafe' } };
  await p.ev(`window.__holdCheck = false; window.__releaseCheck(${JSON.stringify(ready)}); true`);
  await until(() => p.ev(`!FLEET.busy && document.querySelector('${checkBtn}')?.disabled === false`), 'the second check done');
  assert.ok(await p.ev(`document.activeElement === document.querySelector('${elsewhere}')`), 'focus stays where the owner moved it');
  assert.equal(await badge(), 'ready to move', 'a good check: ready');
  assert.ok(await p.ev(`!!document.querySelector('${S} .ready-card .badge.good')`));

  // a failed check after a good one: the old answer marked old, no green ready badge (final-2 F2-1)
  await p.ev('window.__failCheck = true');
  await clickCheck();
  await until(() => p.ev(`flashState().list().some((x) => x.key === 'fleet-check')`), 'the failed check, as the fleet-check flash');
  assert.equal(await p.ev(`!!document.querySelector('${S} .ready-card .badge.good')`), false, 'no green ready badge after a failed check');
  assert.match(await badge(), /^last check failed; this is from \S/, 'the badge says the answer is old, and from when');
  await p.ev('window.__failCheck = false');
  await clickCheck();
  await until(() => p.ev(`!flashState().list().some((x) => x.key === 'fleet-check') && !FLEET.busy`), 'a good check after the failure');
  // (this check is the server's own answer, ready or not)
  assert.match(await badge(), /^(not )?ready to move$/, 'a good check clears the old mark');

  // until the first answer, the card holds a line for what is left and one for the parity, so the rows
  // below stay put when an answer of one blocker or none comes back
  const rowTop = () => p.ev(`document.querySelector('${S} [data-setting="max_active_tickets"]').getBoundingClientRect().top`);
  for (const answer of [{ ready: false, blockers: ['one thing left'], parity: { hash: 'abc12345' } }, { ready: true, blockers: [], parity: { hash: 'abc12345' } }]) {
    await p.ev("FLEET.data = null; FLEET.error = null; window.__holdCheck = true; window.__releaseCheck = null; true");
    await clickCheck();
    await until(() => p.ev("typeof window.__releaseCheck === 'function'"), 'a check out with nothing known');
    await until(() => p.ev(`!!document.querySelector('${S} .ready-card .ready-pending')`), 'the pending lines');
    const top0 = await rowTop();
    await p.ev(`window.__holdCheck = false; window.__releaseCheck(${JSON.stringify(answer)}); true`);
    await until(() => p.ev(`!FLEET.busy && !document.querySelector('${S} .ready-card .ready-pending')`), 'the answer drawn');
    assert.ok(Math.abs((await rowTop()) - top0) <= 1, `the rows stay put as the answer comes (${answer.blockers.length} blockers)`);
  }

  // Check now fails: the error on the card, kept across a redraw; the button back
  await p.ev('window.__failCheck = true');
  await clickCheck();
  await until(() => p.ev(`/origin unreachable/.test(flashState().list().find((x) => x.key === 'fleet-check')?.text ?? '')`), 'the error, as the fleet-check flash');
  await until(() => p.ev(`document.querySelector('${checkBtn}')?.disabled === false`), 'Check now enabled after a failure');
  await p.ev('render(DATA)');
  assert.match(await p.ev(`flashState().list().find((x) => x.key === 'fleet-check')?.text ?? ''`), /origin unreachable/, 'a redraw keeps the error');
  await p.ev('window.__failCheck = false');
  // a good check clears it
  await clickCheck();
  await until(() => p.ev(`!flashState().list().some((x) => x.key === 'fleet-check') && !FLEET.busy`), 'a good check clears the error');

  // a check refused (403: a view session's answer for any POST, or an owner-side refusal): the card shows
  // a plain read instead, and says it was not checked against origin, with the server's reason (kit-251)
  await p.ev("FLEET.data = null; window.__gets = []; window.__checks = 0; window.__refuseCheck = true; true");
  await clickCheck();
  await until(() => p.ev("window.__checks === 1 && window.__gets.includes('/api/fleet') && !FLEET.busy"), 'a plain read after the refused check');
  const plain = await api('/api/fleet');
  await until(async () => (await p.ev(`JSON.stringify([...document.querySelectorAll('${S} .ready-card .ready-blocker')].map((r) => r.textContent.trim()))`)) === JSON.stringify(plain.blockers), "the plain read's blockers on the card");
  await until(() => p.ev(`/^Couldn't check: a view session changes nothing\\. What shows is a plain read, not checked against origin\\.$/.test(['fleet-check', 'fleet-plain'].map((k) => flashState().list().find((x) => x.key === k)?.text).filter(Boolean).map((x, i, a) => (i < a.length - 1 ? x.replace(/\\.?$/, '.') : x)).join(' '))`), 'the flashes say the read was not checked against origin, and why');
  assert.match(await badge(), /^last check failed; this is from \S/, 'the badge says the check failed');
  await p.ev('window.__refuseCheck = false');
});

// The Settings page (spec §8, done-whens 3, 6 and 7): every setting under its group, the two worker
// limits set on their own rows, and Ready to move? at all times, with Check now.
test('settings page (part 2 of 3: every setting under its group, a limit stepped, saved and refused, the narrow row)', { skip: SKIP, timeout: 600000 }, async (t) => {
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
  // answers a view session's POST (kit-250)
  await p.ev(`(() => {
    window.__gets = []; window.__checks = 0; window.__sets = []; window.__holdFleet = false; window.__holdCheck = false; window.__failCheck = false; window.__refuseCheck = false;
    const real = window.fetch;
    const json = (body, status) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    window.fetch = (u, o) => {
      const url = String(u);
      if (!o || !o.method || o.method === 'GET') window.__gets.push(url);
      if (url === '/api/owner-setting' && o && o.method === 'POST') window.__sets.push(JSON.parse(o.body));
      const isCheck = url === '/api/fleet-check' && o && o.method === 'POST';
      if (isCheck) window.__checks += 1;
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

  // every setting, once, under its group, in settings_all's order
  const data = await api('/api/data');
  const all = data.settings_all;
  assert.ok(Array.isArray(all) && all.length > 20, 'settings_all served');
  const list = (a) => (a.length ? `${a.length}: ${a.join(', ')}` : 'none');
  const text = (e) => {
    if (e.withheld) return 'withheld';
    if (e.shown === 'hidden') return 'not shown here';
    if (e.shown === 'names') return list(e.value || []);
    if (e.shown === 'count') return e.value ? String(e.value) : 'none';
    const v = e.value;
    if (v === null || v === undefined) return 'not set';
    if (typeof v === 'boolean') return v ? 'yes' : 'no';
    if (Array.isArray(v)) return list(v.map(String));
    if (typeof v === 'object') return list(Object.keys(v));
    return String(v);
  };
  const order = [...new Set(all.map((e) => e.group))].flatMap((g) => all.filter((e) => e.group === g));
  const rows = JSON.parse(await p.ev(`JSON.stringify([...document.querySelectorAll('${S} .set-row')].map((r) => ({
    key: r.dataset.setting, group: r.closest('.sec')?.querySelector('.lbl')?.textContent,
    name: r.querySelector('.set-name')?.textContent, code: r.querySelector('code.set-key')?.textContent,
    value: r.querySelector('.set-val')?.textContent ?? null, limit: !!r.querySelector('.r .limit'),
    badge: [...r.querySelectorAll('.badge')].map((b) => [b.textContent, b.title]),
    desc: r.nextElementSibling?.matches('.set-desc') ? r.nextElementSibling.textContent : null,
    controls: r.querySelectorAll('input, button, select, textarea').length,
  })))`));
  assert.deepEqual(rows.map((r) => r.key), order.map((e) => e.key), 'every setting once, grouped, in order');
  const LIMITS = ['max_active_tickets', 'max_active_per_component'];
  for (const [i, e] of order.entries()) {
    const r = rows[i];
    assert.equal(r.group, e.group, `${e.key}: under its group`);
    assert.equal(r.name, e.name, `${e.key}: its name`);
    assert.equal(r.code, e.key, `${e.key}: its key in mono`);
    assert.deepEqual(r.badge, e.owner_only ? [['yours to change', e.owner_only]] : [], `${e.key}: "yours to change" exactly on owner_only`);
    assert.ok(r.desc !== null && r.desc.startsWith(e.description), `${e.key}: its description under it`);
    if (LIMITS.includes(e.key)) { assert.ok(r.limit, `${e.key}: the control`); assert.equal(e.group, 'Fleet and capacity'); }
    else { assert.equal(r.value, text(e), `${e.key}: its value`); assert.equal(r.controls, 0, `${e.key}: nothing editable`); }
  }
  assert.ok(LIMITS.every((k) => rows.some((r) => r.key === k)), 'both limits drawn');

  // a limit: No limit, − and + around the number, Save hidden until changed
  const L = `${S} [data-setting="max_active_tickets"]`;
  const num = () => p.ev(`document.querySelector('${L} .stepper b').textContent`);
  const saveShown = () => p.ev(`(() => { const b = document.querySelector('${L} [data-limit-save]'); return !!b && !b.hidden && getComputedStyle(b).display !== 'none'; })()`);
  assert.ok(await p.ev(`!!document.querySelector('${L} .seg [data-limit-none]') && document.querySelector('${L} [data-limit-none]').textContent === 'No limit'`), 'a No limit button');
  assert.ok(await p.ev(`!!document.querySelector('${L} [data-limit-step="-1"]') && !!document.querySelector('${L} [data-limit-step="1"]')`), '− and +');
  assert.equal(await p.ev(`document.querySelector('${L} [data-limit-none]').getAttribute('aria-pressed')`), 'true', 'no limit by default');
  assert.equal(await saveShown(), false, 'Save hidden until changed');
  await p.click(`${L} [data-limit-step="1"]`);
  await until(async () => (await num()) === '1', '+ from No limit gives 1');
  assert.ok(await saveShown(), 'Save shown once changed');
  await p.click(`${L} [data-limit-step="-1"]`);
  assert.equal(await num(), '1', '− at 1 stays 1');
  for (let i = 0; i < 21; i++) await p.click(`${L} [data-limit-step="1"]`);
  await until(async () => (await num()) === '20', 'up to 20');
  assert.equal(await num(), '20', '+ at 20 stays 20');
  // back to 2, and a redraw keeps it and Save (review focus 2)
  await p.click(`${L} [data-limit-none]`);
  await p.click(`${L} [data-limit-step="1"]`);
  await p.click(`${L} [data-limit-step="1"]`);
  await until(async () => (await num()) === '2', 'the value 2');
  await p.ev('render(DATA); render(DATA)');
  assert.equal(await num(), '2', 'a redraw keeps the pressed value');
  assert.ok(await saveShown(), 'a redraw keeps Save');

  // Save posts { key, value }; the label is then the server's: saved, until the supervisor lands it
  await p.click(`${L} [data-limit-save]`);
  await until(() => p.ev('window.__sets.length === 1'), 'the save posted');
  assert.deepEqual(JSON.parse(await p.ev('JSON.stringify(window.__sets)')), [{ key: 'max_active_tickets', value: 2 }]);
  const label = () => p.ev(`document.querySelector('${S} [data-setting-desc="max_active_tickets"] .set-label')?.textContent ?? null`);
  let asked = null;
  await until(async () => { asked = (await api('/api/data')).asked_settings?.max_active_tickets; return asked && asked.asked === 2 && (await label()) === asked.label; }, "the row's label is the server's");
  assert.match(asked.label, /^saved; applies once the supervisor lands it$/i, 'saved, not yet in force (main still has none)');
  await until(async () => !(await saveShown()), 'Save hidden once saved');
  assert.equal(await num(), '2', 'the control shows the value asked for');

  // No limit, then Save: value null
  await p.click(`${L} [data-limit-none]`);
  await until(() => saveShown(), 'Save shown for No limit');
  await p.click(`${L} [data-limit-save]`);
  await until(() => p.ev('window.__sets.length === 2'), 'the No limit save posted');
  assert.deepEqual(JSON.parse(await p.ev('JSON.stringify(window.__sets[1])')), { key: 'max_active_tickets', value: null });
  await until(async () => !(await saveShown()) && await p.ev('SAVING === 0'), 'the No limit save done');

  // a refusal: the server's reason by the control
  await p.ev("saveLimit('max_active_tickets', 0)");
  await until(() => p.ev(`/whole number from 1 to 20/.test(flashState().list().find((x) => x.key === 'press:owner-setting:max_active_tickets')?.text ?? '')`), "the server's reason, as the Not saved flash");
  await until(() => p.ev('SAVING === 0'), 'the refusal done');
  assert.match(await p.ev(`flashState().list().find((x) => x.key === 'press:owner-setting:max_active_tickets').text`), /whole number from 1 to 20/, 'a redraw keeps the reason');

  // below 700px a row's value sits under its name
  await size(690, 800);
  await until(() => p.ev(`(() => { const r = document.querySelector('${S} [data-setting="tick_minutes"]'); const t = r.querySelector('.t').getBoundingClientRect(), v = r.querySelector('.r').getBoundingClientRect(); return v.top >= t.bottom - 1; })()`), 'the value box below the name box at 690');
  await size(1440, 900);
});
