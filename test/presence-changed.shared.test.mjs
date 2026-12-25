import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { aged, append, builds, closeEvery, dash, data, fixtures, good, setSleep, sig, until } from './lib/kit-1205-presence-changed.mjs';

after(async () => {
  await closeEvery();
  for (const p of Object.values(fixtures)) {
    const { F, d } = await p;
    await d.stop();
    F.done();
  }
});

// the n-th build (0-based) once it has started
const started = (X, n) => until(() => builds(X)[n], `build ${n + 1} to start`, 60000);

// One of the dashboard's own POST actions, as its page sends it.
async function post(X, name, body) {
  const r = await fetch(`${X.url}/api/${name}`, { method: 'POST', headers: { origin: X.url, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: JSON.stringify(body) });
  await r.text();
  return { status: r.status, at: Date.now() };
}
const GAP = 2700; // the spec's 3000 less room for one child's spawn to lag another's

test('presence A13: one build, shared, young and fresh (part 1 of 2: ten GETs at once, young and fresh, and appends during and after a build)', { timeout: 300000 }, async () => {
  const S = await dash('s');
  setSleep(S, 0);
  // the dashboard's own build as it starts listening (kit-595's warm start), ended and no longer young
  await started(S, 0);
  await aged(S);
  const w = builds(S).length;
  assert.equal(w, 1, 'one build as it started, none since');

  // (a) ten GETs at once: one build
  const ten = await Promise.all(Array.from({ length: 10 }, () => data(S)));
  ten.forEach((r, i) => good(r, `GET ${i + 1} of 10`));
  assert.equal(builds(S).length, w + 1, 'ten GETs at once start one build');
  assert.equal(new Set(ten.map((r) => r.body)).size, 1, 'and share it');

  // (b) young and fresh: served from it
  const s0 = sig(S);
  const b = await data(S);
  good(b, '(b)');
  assert.equal(sig(S), s0, 'nothing wrote run/log between');
  assert.ok(b.at - builds(S)[w].end < 3000, `(b) asked within 3 s of the build (${b.at - builds(S)[w].end} ms)`);
  assert.equal(builds(S).length, w + 1, 'a GET within 3 s of a fresh build is served from it');
  assert.equal(b.body, ten[0].body, 'the same data');

  // (c) an append during a build: a GET after it waits for the next build. B sleeps 1 s and the
  // builds after it don't, so without the 3 s cap B' would start about 1.5 s after B (red at 2700)
  await aged(S);
  setSleep(S, 1000);
  let n = builds(S).length;
  const g1 = data(S);
  const B = await started(S, n);
  setSleep(S, 0);
  assert.equal(builds(S)[n].end, null, 'B is running');
  const tApp = append(S);
  assert.equal(builds(S)[n].end, null, "the append landed while B ran");
  const g2 = data(S);
  const [r1, r2] = await Promise.all([g1, g2]);
  good(r1, '(c) the GET that started B');
  good(r2, '(c) the GET after the append');
  const [Bd, B2] = [builds(S)[n], builds(S)[n + 1]];
  assert.ok(B2, 'the GET after the append started a new build');
  assert.ok(B2.start >= tApp, 'the new build started after the append');
  assert.ok(B2.start >= Bd.end, 'one build at a time');
  assert.ok(B2.start - B.start >= GAP, `builds start at least 3 s apart (${B2.start - B.start} ms)`);
  assert.ok(r2.at >= B2.end, 'the GET after the append was answered by the new build');
  assert.ok(r1.at < B2.end, 'the GET that started B was answered by B');

  // (d) an append after a build, while it is young: the next GET waits for a new build
  n = builds(S).length;
  const tApp2 = append(S);
  const r3 = await data(S);
  good(r3, '(d)');
  assert.ok(tApp2 - B2.end < 3000, '(d) appended while the last build was young');
  const B3 = builds(S)[n];
  assert.ok(B3, 'an append after a young build: a new build');
  assert.ok(B3.start >= tApp2, 'started after the append');
  assert.ok(B3.start - B2.start >= GAP, `at least 3 s after the last start (${B3.start - B2.start} ms)`);
  assert.ok(r3.at >= B3.end, 'answered by it');

});

test('presence A13: one build, shared, young and fresh (part 2 of 2: POSTs during and after a build)', { timeout: 300000 }, async () => {
  const S = await dash('s');
  setSleep(S, 0);
  // the dashboard's own build as it starts listening (kit-595's warm start), ended and no longer young
  await started(S, 0);
  await aged(S);
  const w = builds(S).length;
  // the dashboard is part 1's when both run: the builds it made before are not this part's (kit-1205)

  // (e) a POST action (the ACTIONS table) during a build: the next GET waits for a new build
  await aged(S);
  setSleep(S, 6000);
  let n = builds(S).length;
  const g4 = data(S);
  const C = await started(S, n);
  setSleep(S, 1000);
  const s1 = sig(S);
  const p = await post(S, 'preview-stop', { name: 'zqx-none' });
  assert.ok(p.status === 200 || p.status === 400, `preview-stop was answered (${p.status})`);
  assert.equal(builds(S)[n].end, null, 'C is still running when the POST is answered');
  assert.equal(sig(S), s1, 'the POST wrote nothing to run/log');
  const r5 = await data(S);
  const r4 = await g4;
  good(r4, "(e) C's own GET");
  good(r5, '(e) the GET after the POST');
  const [Cd, C2] = [builds(S)[n], builds(S)[n + 1]];
  assert.ok(C2, 'the GET after the POST started a new build');
  assert.ok(C2.start >= Cd.end, 'after C ended');
  assert.ok(r5.at >= C2.end, 'the GET after the POST was answered by the new build');
  assert.ok(r4.at < C2.end, "C's own GET was answered by C");

  // (f) a POST through another branch (owner-setting, refused before any child), after a young build
  setSleep(S, 0);
  n = builds(S).length;
  const s2 = sig(S);
  const q = await post(S, 'owner-setting', { key: 'zq8', value: 1 });
  assert.equal(q.status, 400, 'owner-setting refuses an unknown key');
  assert.equal(sig(S), s2, 'the POST wrote nothing to run/log');
  assert.ok(q.at - C2.end < 3000, '(f) posted while the last build was young');
  const r6 = await data(S);
  good(r6, '(f)');
  const D = builds(S)[n];
  assert.ok(D, 'a POST answered: the next GET gets a new build');
  assert.ok(D.start >= q.at - 50, 'started after the POST was answered');
  assert.ok(r6.at >= D.end, 'answered by it');
});
