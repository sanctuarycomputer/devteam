import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { monoFixture, json, dashboardOnFreePort } from './lib/kit.mjs';
import { ownerSettingSignature, paneSignature } from '../cloud/gateway.mjs';
import { DASH, SUP, choreWt, clearChore, logLines, ownerKeys, prFile } from './lib/kit-1205-owner-setting.mjs';

// A fixture whose dashboards go before it does, in one after hook (kit-1121). Until stop() ends its
// group, a dashboard and what it started (the hello child, a dashboard-data build) write run/cache/
// into the fixture, so a removal before the stop races them: ENOTEMPTY. Hooks run in the order they
// are added and one that throws skips the rest, so with the fixture's hook first its failure also
// left the dashboard running, its pipes holding the file open to the 300 s watchdog. cleanup() stops
// every dashboard, then removes the fixture even when a stop throws; a failed removal fails at once,
// naming what was left. stop() reaches only the dashboard's own group: what it starts in groups of
// their own (the Library's git fetch, preview probes) is outside it, and no case here starts them.
function dashFixture(t, name, remove = (F) => F.done()) {
  const F = monoFixture(name);
  const dashes = [];
  const cleanup = async () => {
    try { for (const d of dashes) await d.stop(); } finally {
      try { remove(F); } catch (e) {
        let left = [];
        try { left = fs.readdirSync(F.base, { recursive: true }).slice(0, 8); } catch {}
        throw new Error(`${name}: removing the fixture failed after its dashboards stopped (${e.code ?? e.message}); left: ${left.join(', ') || 'nothing listed'}`, { cause: e });
      }
    }
  };
  t.after(cleanup);
  return { F, dashes, cleanup };
}
// A dashboard on a port of its own (--port, so run/dashboard-port isn't written and the port comes
// from run/dashboard.log), and posts as the page's own; its fixture's cleanup stops it.
async function dashFor(R, env = {}) {
  const { F } = R;
  // dashboardOnFreePort: a port freePort found can be taken before the dashboard binds it, and a
  // dashboard that lost it exits; started again on another, not waited on for 2 min
  const { dash: d, port } = await dashboardOnFreePort(F.old, F.env(env));
  R.dashes.push(d);
  const B = `http://127.0.0.1:${port}`;
  const own = { origin: B, 'sec-fetch-site': 'same-origin' };
  // a request that never answers fails here in 60 s, by name, not at the file's watchdog
  const post = (body, headers = own, type = 'application/json') => fetch(`${B}/api/owner-setting`, { signal: AbortSignal.timeout(60000), method: 'POST', headers: { 'content-type': type, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { B, port, own, post };
}
const settingActs = (F) => logLines(F).filter((l) => l.type === 'act' && l.class === 'owner-setting');
test('a dashboard fixture stops its dashboards before it goes, and a failed removal fails at once', async (t) => {
  let calls = 0;
  let atRemove = null;
  const R = dashFixture(t, 'owner-setting-cleanup', (F) => {
    if (calls++) return F.done();
    atRemove = R.dashes.map((d) => ({ exited: d.p.exitCode !== null || d.p.signalCode !== null, closed: d.p.stdout.destroyed && d.p.stderr.destroyed }));
    throw Object.assign(new Error('ENOTEMPTY: directory not empty, rmdir'), { code: 'ENOTEMPTY' });
  });
  // added after dashFixture's hook, so it runs after it: the fixture's own hook removed it (spec-1 F1)
  t.after(() => assert.equal(fs.existsSync(R.F.base), false, "dashFixture's own after hook removed the fixture"));
  R.F.lines(R.F.STD);
  await dashFor(R);
  await assert.rejects(R.cleanup(), /^Error: owner-setting-cleanup: removing the fixture failed after its dashboards stopped \(ENOTEMPTY\); left: \S/);
  assert.deepEqual(atRemove, [{ exited: true, closed: true }], 'every dashboard stopped, its pipes closed, before the removal');
});

test('POST /api/owner-setting from the page runs owner-setting', async (t) => {
  const R = dashFixture(t, 'owner-setting-route');
  const { F } = R;
  F.lines(F.STD);
  const D = await dashFor(R);
  let r = await D.post({ key: 'max_active_tickets', value: 7 });
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal((await r.json()).ok, true);
  let acts = settingActs(F);
  assert.equal(acts.length, 1);
  assert.deepEqual([acts[0].by, acts[0].channel, acts[0].key, acts[0].value], ['owner', 'dashboard', 'max_active_tickets', 7]);
  r = await D.post({ key: 'max_active_tickets', value: null });
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal(settingActs(F).at(-1).value, null);
  const n = settingActs(F).length;
  const refused = async (status, body, headers, type, re) => {
    const x = await D.post(body, headers, type);
    assert.equal(x.status, status, `${JSON.stringify(body)} ${JSON.stringify(headers)} ${type}`);
    if (re) assert.match((await x.json()).error, re);
    assert.equal(settingActs(F).length, n, 'nothing written');
  };
  const ok7 = { key: 'max_active_tickets', value: 7 };
  for (const h of [{}, { origin: D.B }, { 'sec-fetch-site': 'same-origin' }, { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' }]) await refused(403, ok7, h);
  await refused(403, ok7, D.own, 'text/plain');
  for (const v of [0, 21]) await refused(400, { key: 'max_active_tickets', value: v }, D.own, undefined, /whole number from 1 to 20/);
  for (const v of [7.5, '7', true]) await refused(400, { key: 'max_active_tickets', value: v }, D.own, undefined, /missing or invalid fields/);
  for (const k of ownerKeys()) await refused(400, { key: k, value: 3 }, D.own, undefined, /owner's own setting/);
  await refused(400, { key: 'nope', value: 3 }, D.own, undefined, /not a setting the owner asks for/);
  // exactly { key, value }, at most 512 bytes: the route's own checks (task-3 T3-1)
  await refused(400, { key: 'max_active_tickets', value: 7, extra: 1 }, D.own, undefined, /missing or invalid fields: \{ key, value \}/);
  await refused(400, { key: 'max_active_tickets' }, D.own, undefined, /missing or invalid fields: \{ key, value \}/);
  await refused(400, `${JSON.stringify(ok7)}${' '.repeat(600)}`, D.own, undefined, /missing or invalid fields/);
  // 7.0 is the number 7 once parsed: accepted
  r = await D.post('{"key":"max_active_tickets","value":7.0}');
  assert.equal(r.status, 200, await r.clone().text());
  acts = settingActs(F);
  assert.equal(acts.length, n + 1);
  assert.equal(acts.at(-1).value, 7);
});

test("on a box the save needs the gateway's owner-setting signature, once", async (t) => {
  const R = dashFixture(t, 'owner-setting-box');
  const { F } = R;
  F.lines(F.STD);
  const pair = crypto.generateKeyPairSync('ed25519');
  const priv = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
  const pub = path.join(F.base, 'thread-key.pub');
  fs.writeFileSync(pub, pair.publicKey.export({ type: 'spki', format: 'pem' }));
  const box = { DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_GATEWAY_THREAD_KEY: pub };
  const D = await dashFor(R, box);
  const body = JSON.stringify({ key: 'max_active_tickets', value: 7 });
  const signed = (sig) => D.post(body, { ...D.own, ...sig });
  let r = await D.post(body);
  assert.equal(r.status, 403);
  assert.match((await r.json()).error, /on a box the owner saves settings only through the box's gateway/);
  const other = crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
  for (const [why, sig] of [
    ['another key', ownerSettingSignature(other, D.port, Buffer.from(body))],
    ['another port', ownerSettingSignature(priv, D.port + 1, Buffer.from(body))],
    ['another body', ownerSettingSignature(priv, D.port, Buffer.from(body.replace('7', '8')))],
    ['too old', ownerSettingSignature(priv, D.port, Buffer.from(body), Date.now() - 10 * 60000)],
    ['a pane-answer signature', paneSignature(priv, D.port, Buffer.from(body))],
  ]) {
    r = await signed(sig);
    assert.equal(r.status, 403, why);
  }
  assert.equal(settingActs(F).length, 0);
  const sig = ownerSettingSignature(priv, D.port, Buffer.from(body));
  r = await signed(sig);
  assert.equal(r.status, 200, await r.clone().text());
  const [act] = settingActs(F);
  assert.deepEqual([act.by, act.value, act.proof.nonce, act.proof.port], ['owner', 7, sig['x-devteam-gateway-nonce'], D.port]);
  r = await signed(sig);
  assert.equal(r.status, 403);
  assert.match((await r.json()).error, /used already/);
  // the command the dashboard runs: the log remembers the nonce past a restart
  const cli = (args, input) => F.run(F.old, ['owner-setting', ...args], { ...box, ...DASH }, input);
  const refusedCli = (args, input, re) => { const x = cli(args, input); assert.notEqual(x.status, 0, x.out); assert.match(x.err, re); };
  refusedCli(['max_active_tickets', '7'], JSON.stringify({ proof: act.proof }), /taken already/);
  refusedCli(['max_active_tickets', '7'], '', /on a box the owner saves settings only on the dashboard through the box's gateway/);
  const proofOf = (b, port = D.port) => { const h = ownerSettingSignature(priv, port, Buffer.from(b)); return { port, ts: h['x-devteam-gateway-ts'], nonce: h['x-devteam-gateway-nonce'], sig: h['x-devteam-gateway-sig'], body: Buffer.from(b).toString('base64') }; };
  refusedCli(['max_active_tickets', '7'], JSON.stringify({ proof: proofOf(JSON.stringify({ key: 'max_active_tickets', value: 9 })) }), /signed another/);
  refusedCli(['max_active_tickets', '7'], JSON.stringify({ proof: proofOf(JSON.stringify({ key: 'max_active_per_component', value: 7 })) }), /signed another/);
  refusedCli(['max_active_tickets', '7'], JSON.stringify({ proof: proofOf(body, D.port + 1) }), /another dashboard/);
  // the signed body is exactly { key, value } (task-3 T3-2)
  refusedCli(['max_active_tickets', '7'], JSON.stringify({ proof: proofOf(JSON.stringify({ key: 'max_active_tickets', value: 7, extra: 1 })) }), /signed another/);
  // and the reverse of domain separation at the kit: an owner-setting signature answers no pane (task-3 T3-3)
  const press = JSON.stringify({ digest: 'a'.repeat(40), option: 1, token: 't' });
  const pressProof = proofOf(press);
  const pane = F.run(F.old, ['pane', 'answered', '--owner'], box, JSON.stringify({ digest: 'a'.repeat(40), option: 1, label: 'Yes', first: 'Q', keys: '1', taken: true, proof: pressProof }));
  assert.notEqual(pane.status, 0);
  assert.match(pane.err, /its signature is not the gateway's/);
  // a fresh, valid proof for this dashboard: the CLI takes it
  const fresh = cli(['max_active_tickets', '7'], JSON.stringify({ proof: proofOf(body) }));
  assert.equal(fresh.status, 0, fresh.err);
  const n = settingActs(F).length;
  for (const b of [JSON.stringify({ key: 'max_active_tickets', value: 7, extra: 1 }), JSON.stringify({ key: 'max_active_tickets', value: 7, pad: 'x'.repeat(600) }), `${body}${' '.repeat(600)}`]) {
    r = await D.post(b, { ...D.own, ...ownerSettingSignature(priv, D.port, Buffer.from(b)) });
    assert.equal(r.status, 400, b.slice(0, 80));
  }
  assert.equal(settingActs(F).length, n);
  assert.equal(F.run(F.old, ['log-check'], box).status, 0);
});

test('owner-setting-unlanded and the Settings label follow main, a landed override and Upkeep (part 1 of 2: states 1 to 7)', () => {
  const F = monoFixture('owner-setting-label');
  const { old, ok, run, g } = F;
  const ENV = { ...SUP, DEVTEAM_CGROUP: path.join(F.base, 'none'), DEVTEAM_MEMINFO: path.join(F.base, 'none') };
  const view = () => json(ok(old, ['dashboard-data'], ENV)).asked_settings.max_active_tickets;
  const unlanded = () => json(ok(old, ['metrics', '--json'], ENV)).findings.filter((f) => f.kind === 'owner-setting-unlanded');
  const ask = (v) => ok(old, ['owner-setting', 'max_active_tickets', v], DASH);
  // a settings chore from main: fn edits it, then it lands through merge --chore
  const chore = (fn) => { if (fs.existsSync(choreWt(F))) clearChore(F); ok(old, ['chore', 'start', 'settings'], SUP); fn(); };
  const land = (title) => {
    ok(old, ['chore', 'pr', 'settings', '--title', title], SUP);
    prFile(F, title);
    const m = run(old, ['merge', '--chore', 'settings'], SUP);
    assert.equal(m.status, 0, `${m.out}\n${m.err}`);
    g(['fetch', '-q', 'origin'], old);
  };
  const SAVED = "Saved; applies once the supervisor lands it";
  try {
    F.lines(F.STD);
    // 1. no act, key not on main
    let v = view();
    assert.deepEqual(v, { value: null, shown: 'No limit', label: "The kit's default", asked: null, act: null });
    assert.equal(unlanded().length, 0);
    // 2. no act, main sets 4
    F.edit((j) => { j.max_active_tickets = 4; }); g(['commit', '-qam', 'four'], old); g(['push', '-q', 'origin', 'main'], old);
    assert.equal(view().label, 'Set by the supervisor');
    // 3. the owner asks for 7
    const a7 = ask('7');
    v = view();
    assert.deepEqual(v, { value: 4, shown: '4', label: SAVED, asked: 7, act: a7 });
    let [f] = unlanded();
    assert.equal(f.severity, 'medium');
    assert.equal(f.subject, 'max_active_tickets');
    assert.equal(f.detail, `the owner asked for max_active_tickets 7 (${a7}); main has 4`);
    for (const re of [/chore start settings/, new RegExp(`settings set max_active_tickets 7 --for ${a7}`), /chore pr settings --title/, /merge --chore settings/, /waits until Upkeep runs/]) assert.match(f.suggestion, re);
    assert.doesNotMatch(f.suggestion, /^Upkeep is/);
    // 4. an override without --for, in the chore, not merged: nothing clears
    chore(() => ok(old, ['settings', 'set', 'max_active_tickets', '3'], SUP));
    assert.equal(view().label, SAVED);
    assert.equal(unlanded().length, 1);
    // 5. that chore merged: main has 3
    land('settings: max_active_tickets 3');
    assert.equal(view().label, 'Set by the supervisor (you asked for 7)');
    assert.equal(view().value, 3);
    assert.equal(unlanded().length, 0);
    // 6. the owner asks for 3
    ask('3');
    assert.equal(view().label, 'Set by you');
    // 7. no limit, asked and landed with --for
    const aNone = ask('none');
    assert.equal(view().label, SAVED);
    chore(() => ok(old, ['settings', 'set', 'max_active_tickets', 'none', '--for', aNone], SUP));
    land('settings: max_active_tickets no limit');
    v = view();
    assert.deepEqual(v, { value: null, shown: 'No limit', label: 'Set by you', asked: null, act: aNone });
    assert.equal(unlanded().length, 0);
    assert.equal(run(old, ['log-check']).status, 0);
  } finally { F.done(); }
});
