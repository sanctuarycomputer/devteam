// Sensors you can trust (kit-1305), part 2: confirmed. An error answer (5xx, refused, DNS, TLS) confirms
// itself; a hang or a wrong page is confirmed only when a corroborator its mark names, itself marked and
// not stale, agrees in the same window with a failure that confirms itself: a confirmed down, a failed
// sample of such a kind, or a confirmed down line (ruling d-20261212-154925281).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import crypto from 'node:crypto';
import { scratch, SALIENCE, closedPort, server, proxy, checkOf, fixture } from './lib/sensor-trust-fixture.mjs';

scratch('dt-sensor-trust.confirm-');

// The tests wait far more than they work (timeouts, a stall that holds no CPU, fixtures), so they run
// at once: the file stays well inside the 300 s a test file gets in CI on every Node major.
describe('sensor-trust.confirm', { concurrency: 4 }, () => {
  test('salience T2: a 5xx, refused, DNS or TLS failure confirms itself', async () => {
    const S = await server('self');
    const O = await server('self-ok');
    const closed = await closedPort();
    S.set('fail');
    const F = fixture('self', { sensors: {
      five: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 },
      gone: { kind: 'http', url: `http://127.0.0.1:${closed}/up`, timeout_s: 1, down_after: 1 },
      nx: { kind: 'http', url: `http://dt-nohost-${crypto.randomBytes(4).toString('hex')}.invalid/up`, timeout_s: 1, down_after: 1 },
      tls: { kind: 'http', url: `https://127.0.0.1:${O.port}/up`, timeout_s: 1, down_after: 1 },
    }, salience: SALIENCE });
    await F.poll(null);
    for (const [n, kind] of [['five', 'http-5xx'], ['gone', 'refused'], ['nx', 'dns'], ['tls', 'tls']]) {
      const [d] = F.kinds(n, 'down');
      assert.ok(d, `${n}: down`);
      assert.equal(d.confirmed, true, `${n}: an error answer confirms itself (${JSON.stringify(d)})`);
      assert.equal(d.fail_kind, kind, `${n}: the down says how it failed`);
      assert.ok(Number.isInteger(d.lag_ms), `${n}: and the lag`);
    }
  });
  test('salience T2: a timeout on a punctual round, a wrong status or a missing text is unconfirmed without a corroborator', async () => {
    const H = await server('unc-hang');
    const N = await server('unc-404');
    const T = await server('unc-text');
    H.set('hang');
    N.set('notfound');
    const F = fixture('unconfirmed', { sensors: {
      hang: { kind: 'http', url: H.url, timeout_s: 1, down_after: 1 },
      nf: { kind: 'http', url: N.url, timeout_s: 1, down_after: 1 },
      txt: { kind: 'http', url: T.url, timeout_s: 1, down_after: 1, expect: { contains: 'healthy' } },
    }, salience: SALIENCE });
    await F.poll(null);
    for (const [n, kind] of [['hang', 'timeout'], ['nf', 'mismatch'], ['txt', 'mismatch']]) {
      const [d] = F.kinds(n, 'down');
      assert.ok(d, `${n}: down`);
      assert.equal(d.confirmed, false, `${n}: unconfirmed (${JSON.stringify(d)})`);
      assert.equal(d.fail_kind, kind, `${n}: ${kind}`);
    }
  });
  test('salience T2: a marked corroborator that is down, failed in the window, or wrote a down confirms a hang or a mismatch', async () => {
    const hang = await server('cor-hang');
    const nf = await server('cor-404');
    const bad = await server('cor-502');
    hang.set('hang');
    nf.set('notfound');
    bad.set('fail');
    const sensors = {
      // one route each: (a) api1's saved state is down (no sample, no line); (b) api2 failed once in the
      // window, not down, no line; (c) api3 wrote a down, then lost its run folder (no state, no sample)
      w1: { kind: 'http', url: hang.url, timeout_s: 1, down_after: 1 },
      w2: { kind: 'http', url: hang.url, timeout_s: 1, down_after: 1 },
      w3: { kind: 'http', url: hang.url, timeout_s: 1, down_after: 1 },
      w4: { kind: 'http', url: nf.url, timeout_s: 1, down_after: 1 },
      api1: { kind: 'http', url: bad.url, timeout_s: 1, down_after: 1 },
      api2: { kind: 'http', url: bad.url, timeout_s: 1, down_after: 5 },
      api3: { kind: 'http', url: bad.url, timeout_s: 1, down_after: 1 },
    };
    const s = { sensors, salience: SALIENCE };
    const mark = (n, confirm) => ({ check: checkOf(s, n), ...(confirm ? { confirm_with: confirm } : {}) });
    s.production_sensors = { w1: mark('w1', ['api1']), w2: mark('w2', ['api2']), w3: mark('w3', ['api3']), w4: mark('w4', ['api1']), api1: mark('api1'), api2: mark('api2'), api3: mark('api3') };
    const F = fixture('corroborated', s);
    fs.mkdirSync(F.dir('api1'), { recursive: true });
    fs.writeFileSync(path.join(F.dir('api1'), 'state.json'), JSON.stringify({ state: 'down', since: new Date().toISOString(), fails: 0, confirmed: true }));
    for (const n of ['api2', 'api3']) await F.poll(n);
    assert.equal(F.state('api1').state, 'down', 'api1 is down');
    assert.equal(F.kinds('api1', 'down').length, 0, 'and wrote no line');
    assert.notEqual(F.state('api2').state, 'down', 'api2 failed once, not down');
    assert.equal(F.kinds('api3', 'down').length, 1, 'api3 wrote a down');
    fs.rmSync(F.dir('api3'), { recursive: true, force: true });
    for (const n of ['w1', 'w2', 'w3', 'w4']) await F.poll(n);
    for (const [n, kind, why] of [['w1', 'timeout', '(a) its corroborator is down'], ['w2', 'timeout', '(b) its corroborator failed in the window'], ['w3', 'timeout', '(c) its corroborator wrote a down in the window'], ['w4', 'mismatch', 'a mismatch, its corroborator down']]) {
      const [d] = F.kinds(n, 'down');
      assert.ok(d, `${n}: down`);
      assert.equal(d.confirmed, true, `${n}: confirmed: ${why} (${JSON.stringify(d)})`);
      assert.equal(d.fail_kind, kind, `${n}: ${kind}`);
      assert.equal(d.trust, 'production', `${n}: a marked sensor`);
    }
  });
  test('salience T2: a sensor judges after every check of its poll is done, so a corroborator failing in the same poll counts', async () => {
    const nf = await server('same-404');
    const late = await server('same-late502');
    nf.set('notfound');
    late.set('late502');
    // one poll of both: a's wrong page comes back at once, b's 502 (a failure that confirms itself) only
    // after 1.5 s a try, so it is written after a's check has ended
    const sensors = {
      a: { kind: 'http', url: nf.url, timeout_s: 2, down_after: 1 },
      b: { kind: 'http', url: late.url, timeout_s: 5, down_after: 3 },
    };
    const s = { sensors, salience: SALIENCE };
    const mark = (n, confirm) => ({ check: checkOf(s, n), ...(confirm ? { confirm_with: confirm } : {}) });
    s.production_sensors = { a: mark('a', ['b']), b: mark('b') };
    const F = fixture('same-poll', s);
    await F.poll(null);
    const b = F.samples('b').at(-1);
    assert.equal(b.fail_kind, 'http-5xx', `b's late 502 (${JSON.stringify(b)})`);
    assert.notEqual(F.state('b').state, 'down', 'b is not down: one failure of three');
    const [d] = F.kinds('a', 'down');
    assert.ok(d, 'a: down');
    assert.equal(d.fail_kind, 'mismatch', 'a: a wrong page');
    assert.equal(d.confirmed, true, `a: confirmed by b's failure in the same poll (${JSON.stringify(d)})`);
  });

  test('salience T2: through a proxy a 502, 503 or 504 or a refused connection needs a corroborator; a 500 still confirms itself', async () => {
    const P = await proxy('via');
    const S = {};
    for (const [n, mode] of [['p502', 'fail'], ['p503', 'err503'], ['p504', 'err504'], ['p500', 'err500']]) { S[n] = await server(`via-${n}`); S[n].set(mode); }
    const plain = await server('via-plain');
    const closed = await closedPort();
    const F = fixture('proxied', { sensors: {
      ...Object.fromEntries(Object.entries(S).map(([n, s]) => [n, { kind: 'http', url: s.url, timeout_s: 2, down_after: 1 }])),
      pref: { kind: 'http', url: `http://127.0.0.1:${closed}/up`, timeout_s: 2, down_after: 1 },
      // an https URL with only HTTP_PROXY set: Node falls back to it, so it counts as proxied
      phttps: { kind: 'http', url: `https://127.0.0.1:${plain.port}/up`, timeout_s: 2, down_after: 1 },
      // NO_PROXY names the host: counted as proxied anyway, the safe side
      pno: { kind: 'http', url: S.p502.url, timeout_s: 2, down_after: 1 },
      // a lowercase http_proxy alone (Linux boxes often set only that), and proxy use on by --use-env-proxy
      plow: { kind: 'http', url: S.p502.url, timeout_s: 2, down_after: 1 },
      popt: { kind: 'http', url: S.p502.url, timeout_s: 2, down_after: 1 },
    }, salience: SALIENCE });
    const via = (proxyUrl, more = {}) => ({ NODE_USE_ENV_PROXY: '1', HTTP_PROXY: proxyUrl, ...more });
    const poll = async (n, env) => { const r = await F.dt(['sensor', 'poll', '--name', n, '--json'], env); assert.equal(r.status, 0, `sensor poll ${n}: ${r.stderr}`); };
    for (const n of ['p502', 'p503', 'p504', 'p500', 'phttps']) await poll(n, via(P.url));
    // the proxy's own port refuses (node 18, which goes direct, meets the same closed target port)
    await poll('pref', via(`http://127.0.0.1:${closed}`));
    await poll('pno', via(P.url, { NO_PROXY: '127.0.0.1' }));
    await poll('plow', { NODE_USE_ENV_PROXY: '1', http_proxy: P.url });
    // node 18 and 20 refuse the flag in NODE_OPTIONS: that case runs where the node under test takes it
    const optOk = spawnSync(process.execPath, ['-e', '0'], { env: { PATH: process.env.PATH, NODE_OPTIONS: '--use-env-proxy' } }).status === 0;
    if (optOk) await poll('popt', { NODE_OPTIONS: '--use-env-proxy', HTTP_PROXY: P.url });
    for (const [n, kind, confirmed, why] of [
      ['p502', 'http-5xx', false, 'a 502 through a proxy may be the proxy\'s own'],
      ['p503', 'http-5xx', false, 'a 503 through a proxy may be the proxy\'s own'],
      ['p504', 'http-5xx', false, 'a 504 through a proxy may be the proxy\'s own'],
      ['p500', 'http-5xx', true, 'a 500 through a proxy is the target\'s own'],
      ['pref', 'refused', false, 'a refused connection through a proxy may be the proxy\'s port'],
      ['pno', 'http-5xx', false, 'NO_PROXY is not read: a 502 still needs a corroborator'],
      ['plow', 'http-5xx', false, 'a lowercase http_proxy alone: proxied'],
      ...(optOk ? [['popt', 'http-5xx', false, '--use-env-proxy in NODE_OPTIONS: proxied']] : []),
    ]) {
      const s = F.samples(n).at(-1);
      assert.equal(s.proxied, true, `${n}: proxied (${JSON.stringify(s)})`);
      const [d] = F.kinds(n, 'down');
      assert.ok(d, `${n}: down`);
      assert.equal(d.fail_kind, kind, `${n}: ${kind}`);
      assert.equal(d.confirmed, confirmed, `${n}: ${why} (${JSON.stringify(d)})`);
    }
    assert.equal(F.samples('phttps').at(-1).proxied, true, 'an https URL with only HTTP_PROXY counts as proxied');
  });

  test('salience T2: a corroborator that is not marked, has a stale mark, failed only long ago, or only degraded is ignored', async () => {
    const hang = await server('ign-hang');
    const bad = await server('ign-502');
    hang.set('hang');
    bad.set('fail');
    const w = { kind: 'http', url: hang.url, timeout_s: 1, down_after: 1 };
    const sensors = { w1: { ...w }, w2: { ...w }, w3: { ...w }, w4: { ...w }, x1: { kind: 'http', url: bad.url, timeout_s: 1, down_after: 1 }, x2: { kind: 'http', url: bad.url, timeout_s: 1, down_after: 1 }, x3: { kind: 'http', url: bad.url, timeout_s: 1, down_after: 1 }, x4: { kind: 'http', url: bad.url, timeout_s: 1, down_after: 1 } };
    const s = { sensors, salience: SALIENCE };
    const mark = (n, confirm) => ({ check: checkOf(s, n), ...(confirm ? { confirm_with: confirm } : {}) });
    // x1 is not a key of production_sensors (validate refuses that; a poll may still meet it); x2's mark is stale
    s.production_sensors = { w1: mark('w1', ['x1']), w2: mark('w2', ['x2']), w3: mark('w3', ['x3']), w4: mark('w4', ['x4']), x2: { check: 'sha256:stale' }, x3: mark('x3'), x4: mark('x4') };
    const F = fixture('ignored', s);
    await F.poll('x1');
    await F.poll('x2');
    assert.equal(F.state('x1').state, 'down', 'x1 is down, but unmarked');
    assert.equal(F.state('x2').state, 'down', 'x2 is down, but its mark is stale');
    // x3 failed two hours ago only (a 502, which would confirm itself in the window); x4 failed in the window, but degraded
    const line = (min, extra) => `${JSON.stringify({ at: new Date(Date.now() - min * 60000).toISOString(), ok: false, status: null, ms: 1000, error: 'no answer in 1s', ...extra })}\n`;
    for (const [n, txt] of [['x3', line(120, { status: 502, error: 'HTTP 502', fail_kind: 'http-5xx' })], ['x4', line(0.5, { fail_kind: 'degraded', degraded: true })]]) { fs.mkdirSync(F.dir(n), { recursive: true }); fs.writeFileSync(path.join(F.dir(n), 'samples.jsonl'), txt); }
    for (const n of ['w1', 'w2', 'w3', 'w4']) await F.poll(n);
    for (const [n, why] of [['w1', 'its corroborator is not marked'], ['w2', 'its corroborator\'s mark is stale'], ['w3', 'its corroborator\'s failure is out of the window'], ['w4', 'its corroborator\'s only failure was degraded']]) {
      const [d] = F.kinds(n, 'down');
      assert.ok(d, `${n}: down`);
      assert.equal(d.confirmed, false, `${n}: unconfirmed: ${why} (${JSON.stringify(d)})`);
    }
  });
  test('salience T2: a resolver that did not answer (EAI_AGAIN) needs a corroborator, a host that does not exist (ENOTFOUND) confirms itself, and through a proxy any DNS failure needs one', async () => {
    const closed = await closedPort();
    const url = `http://127.0.0.1:${closed}/up`;
    const F = fixture('dns', { sensors: {
      again: { kind: 'http', url, timeout_s: 2, down_after: 1 },
      nx: { kind: 'http', url, timeout_s: 2, down_after: 1 },
      pnx: { kind: 'http', url, timeout_s: 2, down_after: 1 },
    }, salience: SALIENCE });
    // a test-only hook fails the fetch with this error code, as getaddrinfo would: no resolver of this box is asked
    const poll = async (n, env) => { const r = await F.dt(['sensor', 'poll', '--name', n, '--json'], env); assert.equal(r.status, 0, `sensor poll ${n}: ${r.stderr}`); };
    await poll('again', { DEVTEAM_TEST_SENSOR_ERROR_CODE: 'EAI_AGAIN' });
    await poll('nx', { DEVTEAM_TEST_SENSOR_ERROR_CODE: 'ENOTFOUND' });
    // through a proxy, a lookup failure may be the proxy's own host
    await poll('pnx', { DEVTEAM_TEST_SENSOR_ERROR_CODE: 'ENOTFOUND', NODE_USE_ENV_PROXY: '1', HTTP_PROXY: `http://127.0.0.1:${closed}` });
    const again = F.samples('again').at(-1);
    assert.equal(again.fail_kind, undefined, `EAI_AGAIN has no kind: the resolver didn't answer, which a starved or offline box causes (${JSON.stringify(again)})`);
    assert.equal(F.kinds('again', 'down')[0]?.confirmed, false, 'so its down needs a corroborator');
    const nx = F.samples('nx').at(-1);
    assert.equal(nx.fail_kind, 'dns', `ENOTFOUND is dns: the name doesn't exist (${JSON.stringify(nx)})`);
    assert.equal(F.kinds('nx', 'down')[0]?.confirmed, true, 'a host that does not exist confirms itself');
    const pnx = F.samples('pnx').at(-1);
    assert.equal(pnx.proxied, true, 'proxied');
    assert.equal(pnx.fail_kind, 'dns', 'still dns');
    assert.equal(F.kinds('pnx', 'down')[0]?.confirmed, false, `through a proxy a DNS failure needs a corroborator (${JSON.stringify(F.kinds('pnx', 'down')[0])})`);
  });

  test('salience T2: a reset or an unreachable host has no kind, and a connect or TLS handshake timeout is a timeout: none confirms itself', async () => {
    const closed = await closedPort();
    const url = `http://127.0.0.1:${closed}/up`;
    const cases = [['reset', 'ECONNRESET', undefined], ['unreach', 'EHOSTUNREACH', undefined], ['tlsto', 'ERR_TLS_HANDSHAKE_TIMEOUT', 'timeout'], ['connto', 'ETIMEDOUT', 'timeout']];
    const F = fixture('kinds', { sensors: Object.fromEntries(cases.map(([n]) => [n, { kind: 'http', url, timeout_s: 2, down_after: 1 }])), salience: SALIENCE });
    // the test-only error-code hook, one sensor per poll: the code applies to every sensor of the process
    for (const [n, code, kind] of cases) {
      const r = await F.dt(['sensor', 'poll', '--name', n, '--json'], { DEVTEAM_TEST_SENSOR_ERROR_CODE: code });
      assert.equal(r.status, 0, `sensor poll ${n}: ${r.stderr}`);
      const s = F.samples(n).at(-1);
      assert.equal(s.fail_kind, kind, `${code}: ${kind ?? 'no kind'}, a cause a starved or proxied box can make (${JSON.stringify(s)})`);
      const [d] = F.kinds(n, 'down');
      assert.ok(d, `${code}: down_after 1 writes a down`);
      assert.equal(d.confirmed, false, `${code}: its down needs a corroborator (${JSON.stringify(d)})`);
    }
  });
  test('salience T2: two sensors failing for the same box-side cause never confirm each other: EAI_AGAIN, a proxied refused, an unconfirmed down or its line', async () => {
    const closed = await closedPort();
    const url = `http://127.0.0.1:${closed}/up`;
    const pair = (name) => {
      const s = { sensors: { a: { kind: 'http', url, timeout_s: 2, down_after: 1 }, b: { kind: 'http', url, timeout_s: 2, down_after: 1 } }, salience: SALIENCE };
      s.production_sensors = { a: { check: checkOf(s, 'a'), confirm_with: ['b'] }, b: { check: checkOf(s, 'b'), confirm_with: ['a'] } };
      return fixture(name, s);
    };
    const pollAll = async (F, env) => { const r = await F.dt(['sensor', 'poll', '--json'], env); assert.equal(r.status, 0, `sensor poll: ${r.stderr}`); };
    // one poll, both failing by EAI_AGAIN (the resolver of this box didn't answer): neither confirms the other
    const A = pair('box-eai');
    await pollAll(A, { DEVTEAM_TEST_SENSOR_ERROR_CODE: 'EAI_AGAIN' });
    // one poll, both through a proxy that is down (a refused connection to the proxy)
    const P = pair('box-proxy');
    await pollAll(P, { NODE_USE_ENV_PROXY: '1', HTTP_PROXY: `http://127.0.0.1:${closed}` });
    for (const [F, why] of [[A, 'EAI_AGAIN on both'], [P, 'both refused through the same proxy']]) {
      for (const n of ['a', 'b']) {
        const [d] = F.kinds(n, 'down');
        assert.ok(d, `${why}: ${n} is down`);
        assert.equal(d.confirmed, false, `${why}: ${n}'s down stays unconfirmed (${JSON.stringify(d)}; ${JSON.stringify(F.samples(n).at(-1))})`);
      }
    }
    assert.equal(P.samples('a').at(-1).proxied, true, 'a went through the proxy');
    // a corroborator whose down is itself unconfirmed: (a) by its saved state, (c) by its line alone
    const hang = await server('box-hang');
    hang.set('hang');
    const h = { kind: 'http', url: hang.url, timeout_s: 1, down_after: 1 };
    const s = { sensors: { w1: { ...h }, w2: { ...h }, u1: { ...h }, u2: { ...h } }, salience: SALIENCE };
    s.production_sensors = { w1: { check: checkOf(s, 'w1'), confirm_with: ['u1'] }, w2: { check: checkOf(s, 'w2'), confirm_with: ['u2'] }, u1: { check: checkOf(s, 'u1') }, u2: { check: checkOf(s, 'u2') } };
    const U = fixture('box-unconfirmed', s);
    fs.mkdirSync(U.dir('u1'), { recursive: true });
    fs.writeFileSync(path.join(U.dir('u1'), 'state.json'), JSON.stringify({ state: 'down', since: new Date().toISOString(), fails: 1, confirmed: false }));
    await U.poll('u2');
    assert.equal(U.kinds('u2', 'down')[0]?.confirmed, false, 'u2 wrote an unconfirmed down');
    fs.rmSync(U.dir('u2'), { recursive: true, force: true });
    for (const n of ['w1', 'w2']) await U.poll(n);
    for (const [n, why] of [['w1', 'its corroborator\'s saved down is unconfirmed'], ['w2', 'its corroborator\'s only line is an unconfirmed down']]) {
      const [d] = U.kinds(n, 'down');
      assert.ok(d, `${n}: down`);
      assert.equal(d.confirmed, false, `${n}: unconfirmed: ${why} (${JSON.stringify(d)})`);
    }
  });
  test('salience T2: through a proxy a TLS failure needs a corroborator; without one it confirms itself', async () => {
    const closed = await closedPort();
    const url = `http://127.0.0.1:${closed}/up`;
    const F = fixture('tls', { sensors: { tls: { kind: 'http', url, timeout_s: 2, down_after: 1 }, ptls: { kind: 'http', url, timeout_s: 2, down_after: 1 } }, salience: SALIENCE });
    const poll = async (n, env) => { const r = await F.dt(['sensor', 'poll', '--name', n, '--json'], env); assert.equal(r.status, 0, `sensor poll ${n}: ${r.stderr}`); };
    await poll('tls', { DEVTEAM_TEST_SENSOR_ERROR_CODE: 'CERT_HAS_EXPIRED' });
    // through a proxy, the certificate may be the proxy's own (expired, or an intercepting proxy's)
    await poll('ptls', { DEVTEAM_TEST_SENSOR_ERROR_CODE: 'CERT_HAS_EXPIRED', NODE_USE_ENV_PROXY: '1', HTTP_PROXY: `http://127.0.0.1:${closed}` });
    const tls = F.samples('tls').at(-1);
    assert.equal(tls.fail_kind, 'tls', `an expired certificate is tls (${JSON.stringify(tls)})`);
    assert.equal(F.kinds('tls', 'down')[0]?.confirmed, true, 'without a proxy it confirms itself');
    const ptls = F.samples('ptls').at(-1);
    assert.equal(ptls.proxied, true, 'proxied');
    assert.equal(ptls.fail_kind, 'tls', 'still tls');
    assert.equal(F.kinds('ptls', 'down')[0]?.confirmed, false, `through a proxy a TLS failure needs a corroborator (${JSON.stringify(F.kinds('ptls', 'down')[0])})`);
  });
});
