// Fast threads end to end (kit-107), one part of the test kit-1208 split, with a fixture of its own: in
// Chrome, the viewer on the stub's draft (E15) and Hand over on main (E17).
// test/lib/kit-1208-fast-threads.mjs says what the test does and holds what the parts share. Run: node --test
// test/fast-threads-e2e.viewer.test.mjs (tmux, on a private TMUX_TMPDIR and a server of its own; Node 22 or
// later and a Chrome, and it skips without them)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NO_TMUX, sleep, start, E0 } from './lib/kit-1208-fast-threads.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { dashboardOnFreePort } from './lib/kit.mjs';

test('fast threads end to end (kit-107): E15 and E17', { skip: NO_TMUX, timeout: 290000 }, async (t) => {
  const c = start(t, 'fast-threads-e2e-viewer');
  const { F, it, supPane, stubLog, steer, sup, owedToSup } = c;
  await E0(c);

  await it('E15 in Chrome, the viewer open on the stub\'s chore-artifact draft reloads within 5 s of the stub editing it', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (tt) => {
    const later = cleanup(tt);
    const log = steer('draft demo');
    for (let i = 0; i < 100 && !/ran responder draft demo -> \d/.test(log()); i++) sleep(100);
    assert.match(log(), /ran responder draft demo -> 0/, `the stub drew its draft: ${log()}`);
    const draft = path.join(F.old, '.worktrees', 'chore-artifact-demo');
    assert.ok(fs.existsSync(path.join(draft, 'docs/devteam/project/artifacts/demo')), 'in its chore worktree');
    const e1 = steer('edit demo v1');
    for (let i = 0; i < 50 && !/edited /.test(e1()); i++) sleep(100);
    const { dash, port } = await dashboardOnFreePort(F.old, F.env({ DEVTEAM_ACCOUNTS_MS: '3600000' }));
    later(() => dash.stop());
    const chrome = await openChrome();
    later(() => chrome.close());
    const p = await chrome.newPage();
    later(() => p.close());
    await p.send('Page.enable');
    await p.send('Runtime.enable');
    // the lens's ready messages, with their titles and times: how the test sees a reload
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__titles = []; addEventListener('message', (e) => { const fr = document.getElementById('av-frame'); if (fr && e.source === fr.contentWindow && e.data?.lens === 1 && e.data.type === 'ready') window.__titles.push({ title: e.data.title, t: Date.now() }); });" });
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#artifact/wt/chore-artifact-demo/demo` });
    const until = async (expr, ms, what) => { const end = Date.now() + ms; for (;;) { let v; try { v = await p.ev(expr); } catch {} if (v) return v; if (Date.now() > end) assert.fail(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 50)); } };
    await until("window.__titles?.some((x) => x.title === 'v1')", 30000, 'the draft at v1 in the viewer');
    const e2 = steer('edit demo v2');
    for (let i = 0; i < 100 && !/edited /.test(e2()); i++) sleep(20);
    // from the moment the file is written (the machine's clock, which the page reads too)
    const t0 = Date.now();
    await until(`window.__titles.some((x) => x.title === 'v2' && x.t >= ${t0 - 1000})`, 5000, 'the viewer reloaded to v2 within 5 s of the edit');
    tt.diagnostic('kit-107 E15 ran in Chrome');
  });

  await it('E17 Hand over on main: the stub responder gets the line, marks the note from its draft, and the viewer\'s source is the draft', { skip: canDrive ? false : 'needs Chrome (the mark\'s picture) and a Node with WebSocket' }, async (tt) => {
    const later = cleanup(tt);
    const slug = 'notes-demo';
    const art = path.join(F.old, 'docs/devteam/project/artifacts', slug);
    fs.mkdirSync(art, { recursive: true });
    fs.writeFileSync(path.join(art, 'artifact.json'), `${JSON.stringify({ v: 1, title: 'Notes demo', summary: 'a landed page', by: 'supervisor', for: [] })}\n`);
    fs.writeFileSync(path.join(art, 'index.html'), '<!doctype html><html><head><title>main</title></head><body><h1>main</h1></body></html>\n');
    F.g(['add', '-A', art], F.old);
    F.g(['commit', '-qm', `${slug} lands`], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    const subject = { kind: 'artifact', slug, at: 'main', path: 'index.html', point: { x: 20, y: 20 } };
    const T = F.owner(['thread', 'new', '--title', 'The heading', '--subject', JSON.stringify(subject), '--', 'Make the heading say addressed']).split('\n')[0];
    const before = stubLog().length;
    const h = JSON.parse(F.owner(['artifact', 'handoff', slug, '--json']));
    assert.deepEqual(h, { to: 'responder', typed: true, count: 1, nobody: false }, 'handed to the responder, typed into its pane');
    const log = () => stubLog().slice(before);
    for (let i = 0; i < 1200 && !/ran send supervisor land/.test(log()); i++) sleep(100);
    assert.match(log(), new RegExp(`read \\[devteam info m-\\S+ from owner\\] 1 note on artifact ${slug} is yours`), `the stub's pane got the line:\n${log()}`);
    assert.match(log(), new RegExp(`ran artifact addressed ${T} -> 0`), `the stub marked it:\n${log()}`);
    assert.doesNotMatch(supPane(), new RegExp(`on artifact ${slug} is yours`), "the supervisor's pane didn't get it");
    const v = F.show(T);
    assert.deepEqual([v.check, v.addressed?.by, v.addressed?.draft], ['addressed', 'responder', `chore-artifact-${slug}`], 'addressed by the responder, carrying its draft');
    // the viewer's: /api/threads, whose source Check and Show me open
    const { dash, port } = await dashboardOnFreePort(F.old, F.env({ DEVTEAM_ACCOUNTS_MS: '3600000' }));
    later(() => dash.stop());
    const seen = (await (await fetch(`http://127.0.0.1:${port}/api/threads`)).json()).threads.find((x) => x.id === T);
    assert.deepEqual(seen?.source, { at: `chore-artifact-${slug}`, slug }, 'the viewer opens the draft');
    // main is unchanged, and the landing waits on the supervisor as a handoff
    assert.match(F.g(['show', `origin/main:docs/devteam/project/artifacts/${slug}/index.html`], F.old), /<h1>main<\/h1>/);
    assert.ok(owedToSup(T).length, `thread list --waiting lists the note for its landing:\n${sup(['thread', 'list', '--waiting']).out}`);
  });
});
