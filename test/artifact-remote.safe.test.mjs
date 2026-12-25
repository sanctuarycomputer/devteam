// The Library shows pushes from other machines (kit-750): while the Library or a viewer is open, the
// dashboard fetches origin (main into refs/remotes/origin/<main>, every branch into the kit's own
// refs/devteam-remote/*, --refmap= so nothing else is written) once an interval, one fetch at a time,
// bounded (its process group killed at the timeout), backing off after a failure and saying so; an
// artifact pushed to origin's main shows and an open viewer of it reloads; an origin branch that changes
// project/artifacts/<slug>/ against main (not merged, not squash-merged) shows as a draft from another
// machine, served from that ref's tree after the artifact checks; a local worktree's draft still wins.
// A real dashboard on a fleet fixture whose origin is a bare repo; "the other machine" is a second clone
// that pushes. A git shim on the dashboard's PATH logs every fetch (time, cwd, env, argv, exit) and can
// make one hang with a child of its own. Intervals are shortened by DEVTEAM_ARTIFACT_FETCH_MS /
// _BACKOFF_MS / _TIMEOUT_MS; one case reads the defaults. Budgets are derived from a timed build.
// The Chrome case is in artifact-remote.chrome.test.mjs and the helpers in lib/artifact-remote-fixture.mjs (kit-859).
// Ports: none of its own (lib/kit.mjs's freePort)
// kit-1206: split from test/artifact-remote.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { J, ARTS, art, alive, fetchArgvOk, askRemote, remoteStatus, library, row, bytes, within, demand, snapshot, refsIn, setup } from './lib/artifact-remote-fixture.mjs';


test('artifact remote safe: bounded, one at a time, backs off and says so, refs only, checked before serving', { timeout: 400000 }, async (t) => {
  const { F, spy, other, start } = await setup(t, 'remote-safe', { DEVTEAM_ARTIFACT_FETCH_MS: '1000', DEVTEAM_ARTIFACT_FETCH_TIMEOUT_MS: '2000', DEVTEAM_ARTIFACT_FETCH_BACKOFF_MS: '6000' });
  // S5's branches, pushed before the dashboard starts
  const mb = (n) => 'x'.repeat(n * 1024 * 1024);
  other.push('bad/symlink', 'bad-link', art('link'), { symlinks: { 'evil.html': '/etc/passwd' } });
  // a gitlink (a submodule) in the folder: final-1 F4
  other.push('bad/sub', 'bad-sub', art('sub'));
  other.g(['update-index', '--add', '--cacheinfo', `160000,${other.g(['rev-parse', 'HEAD']).trim()},${ARTS}/bad-sub/mod`]);
  other.g(['commit', '-qm', 'a submodule']);
  other.g(['push', '-q', '-f', 'origin', 'HEAD:refs/heads/bad/sub']);
  other.push('bad/big', 'bad-big', art('big', { 'big.bin': `${mb(8)}x` }));
  other.push('bad/total', 'bad-total', art('total', { 'a.bin': mb(7), 'b.bin': mb(7), 'c.bin': mb(7), 'd.bin': mb(7) }));
  other.push('bad/noindex', 'bad-noindex', { 'artifact.json': J({ v: 1, title: 'no index', summary: 's', by: 'supervisor' }) });
  other.push('bad/dotfile', 'bad-dot', art('dot', { '.secret': 'x' }));
  other.push('bad/manifest', 'bad-manifest', { 'artifact.json': '{"v": 2}', 'index.html': '<p>x</p>' });
  other.push('ok/cdn', 'cdn-mock', art('cdn', { 'index.html': '<!doctype html><script src="https://cdn.jsdelivr.net/npm/react/umd/react.production.min.js"></script><p>cdn</p>' }));
  F.g(['fetch', '-q', 'origin'], F.old);
  const { B, dash } = await start();
  const before = snapshot(F);
  const stop = demand(B);
  t.after(stop);
  // S1: every fetch's env and argv
  await within(10000, async () => spy.fetches().some((f) => f.end !== null), 'a fetch');
  for (const f of spy.fetches()) {
    assert.equal(f.prompt, '0', 'S1: GIT_TERMINAL_PROMPT=0');
    assert.equal(f.askpass, '', 'S1: GIT_ASKPASS empty');
    assert.equal(f.sshAsk, '', 'S1: SSH_ASKPASS empty');
    assert.match(f.sshCmd, /BatchMode=yes/, 'S1: ssh never prompts');
    assert.equal(fetchArgvOk(f.argv), null, `S1: the design's flags and its two refspecs, nothing else (${f.argv})`);
  }
  // S5: each broken branch listed broken and never served; an unpinned CDN served, as a landed one is
  const arts = await within(10000, async () => { const a = await library(B); return row(a, 'cdn-mock', 'origin:ok/cdn') && a; }, 'the branches listed');
  for (const [slug, branch, files] of [['bad-link', 'bad/symlink', ['', 'index.html', 'evil.html']], ['bad-big', 'bad/big', ['', 'index.html', 'big.bin']], ['bad-total', 'bad/total', ['', 'index.html', 'a.bin']], ['bad-noindex', 'bad/noindex', ['', 'artifact.json']], ['bad-dot', 'bad/dotfile', ['', 'index.html', '.secret']], ['bad-manifest', 'bad/manifest', ['', 'index.html']]]) {
    const r = row(arts, slug, `origin:${branch}`);
    assert.ok(r, `S5: ${slug} listed`);
    assert.ok(r.error, `S5: ${slug} listed broken`);
    for (const f of files) assert.equal((await bytes(B, `/artifact/origin/${encodeURIComponent(branch)}/${slug}/${f}`)).status, 404, `S5: ${slug}/${f} not served`);
  }
  const sub = row(arts, 'bad-sub', 'origin:bad/sub');
  assert.match(sub?.error ?? '', /a submodule isn't served/, 'S5: a submodule listed broken');
  for (const f of ['', 'index.html', 'mod']) assert.equal((await bytes(B, `/artifact/origin/bad%2Fsub/bad-sub/${f}`)).status, 404, `S5: bad-sub/${f} not served`);
  const view = await (await fetch(`${B}/api/view?kind=artifact&slug=bad-sub&at=${encodeURIComponent('origin:bad/sub')}`, { headers: { 'sec-fetch-site': 'same-origin' } })).json();
  assert.match(JSON.stringify(view), /a submodule isn't served/, `F4: the viewer says why (${JSON.stringify(view).slice(0, 200)})`);
  assert.equal(row(arts, 'cdn-mock', 'origin:ok/cdn').error, null, 'S5: a CDN warning is no error');
  assert.equal((await bytes(B, '/artifact/origin/ok%2Fcdn/cdn-mock/')).status, 200, 'S5: served, as a landed one is');
  // S6: bad at values
  for (const at of ['origin:../x', 'origin:a//b', 'origin:a.lock', 'origin:@{u}', 'origin:a/.b', `origin:${'b'.repeat(201)}`, 'origin:', 'origin:/x', 'origin:x/']) {
    assert.equal((await bytes(B, `/view/artifact/cdn-mock?at=${encodeURIComponent(at)}`)).status, 404, `S6: /view/artifact at ${at}`);
    assert.equal((await fetch(`${B}/api/artifact-fp?${new URLSearchParams({ slug: 'cdn-mock', at })}`)).status, 400, `S6: /api/artifact-fp at ${at}`);
    assert.equal((await bytes(B, `/artifact/origin/${encodeURIComponent(at.slice(7))}/cdn-mock/`)).status, 404, `S6: /artifact/origin/ at ${at}`);
  }
  // S4: refs only, across fetches that brought main and branches
  other.push('main', 'main-mock', art('main'));
  other.push('ok/cdn', 'cdn-mock', art('cdn 2'));
  await within(10000, async () => row(await library(B), 'main-mock', 'main'), 'main moved');
  assert.deepEqual(snapshot(F), before, 'S4: no worktree, local branch, tag, index, HEAD, file or remote-tracking ref but origin/main changed');
  assert.match(refsIn(F, 'refs/devteam-remote'), /refs\/devteam-remote\/ok\/cdn /, "S4: branches under the kit's own namespace");
  assert.equal(F.g(['rev-parse', 'refs/remotes/origin/main'], F.old), F.g(['rev-parse', 'origin/main'], other.dir), 'S4: origin/main moved to the push');
  // S2: a hung fetch's whole group is killed at the timeout (plus the 2 s grace); never two at once
  const n0 = spy.fetches().length;
  spy.hang(true);
  const hung = await within(5000, async () => spy.fetches().slice(n0).find((f) => f.hang), 'S2: a hung fetch');
  await within(2000 + 2000 + 1000 + 1000, async () => !alive(hung.hang.pid), "S2: the hung fetch's child killed with it");
  const st = await within(3000, async () => { const s = await remoteStatus(B); return s.stale === true && s; }, 'S3: stale said');
  assert.equal(spy.fetches().slice(n0).length, 1, 'S2: no second fetch while one runs or before the back-off');
  assert.equal(st.ok, false, 'S3: the last fetch failed');
  assert.ok(typeof st.error === 'string' && st.error.length > 0 && st.error.length <= 300, 'S3: a short error');
  assert.ok(Date.parse(st.fetched_at) - hung.start <= 2000 + 2000 + 1000, `S2: ended within timeout + grace (${Date.parse(st.fetched_at) - hung.start} ms)`);
  // S3: the next fetch waits for the back-off, then succeeds and stale clears
  spy.hang(false);
  const next = await within(15000, async () => spy.fetches().slice(n0)[1], 'S3: the fetch after the back-off');
  assert.ok(next.start - Date.parse(st.fetched_at) >= 6000 - 200, `S3: backed off (${next.start - Date.parse(st.fetched_at)} ms after the failure)`);
  const all = spy.fetches();
  for (let i = 1; i < all.length; i++) assert.ok(all[i].start >= (all[i - 1].end ?? Date.parse(st.fetched_at)), `S2: fetch ${i} began before ${i - 1} ended (${JSON.stringify([all[i - 1], all[i]].map((f) => ({ start: f.start, end: f.end, hang: f.hang?.at ?? null })))}, failed at ${st.fetched_at})`);
  await within(5000, async () => { const s = await remoteStatus(B); return s.stale === false && s.ok === true; }, 'S3: stale cleared');
  // S7: a cross-site ask refused
  assert.equal((await fetch(`${B}/api/artifact-remote`, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403, 'S7: a cross-site read');
  for (const h of [{ 'sec-fetch-site': 'cross-site' }, { origin: 'http://evil.example' }, { 'content-type': 'text/plain' }]) assert.equal((await askRemote(B, h)).status, 403, `S7: a POST refused (${JSON.stringify(h)})`);
  // the body is {} and nothing else (final-1 F2)
  for (const body of ['{"x":1}', '[]', '', 'hello', `{}${' '.repeat(100)}`]) assert.equal((await askRemote(B, {}, body)).status, 403, `S7: a POST with the body ${JSON.stringify(body.slice(0, 12))} refused`);
  assert.equal((await askRemote(B)).status, 200, 'S7: the page\'s {} still taken');
  // S2 at exit: a fetch under way when the dashboard ends is sent SIGTERM, so git removes its own
  // locks, never a bare SIGKILL (task-2 F1)
  const n1 = spy.fetches().length;
  spy.hang(true);
  const last = await within(5000, async () => spy.fetches().slice(n1).find((f) => f.hang), 'S2: a fetch under way at exit');
  await dash.stop();
  await within(3000, async () => spy.fetches().find((f) => f.start === last.start)?.term, 'S2: the fetch under way at exit got SIGTERM');
  spy.hang(false);
});
