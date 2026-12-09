// kit-1207: H24, H15, H21, H16, H17, H25, H10 of browser-dialogs.handover.test.mjs, split for time.
// A page's confirm, prompt or beforeunload while the owner has the browser (kit-770): shown in the view,
// and the owner's own answer is the one the page gets. Each check is the spec's, named by its id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { a, browser, ok, viewer, within, readState, sleep } from './lib/browser-view-fixture.mjs';
import { MARK, TEXT, dsite, dialogsFile, up, s1Close, isDialog, hold, release, heldDialog, pageGot, allow } from './lib/browser-dialogs-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// CI's Node 22 and 24 jobs have Chrome: there the file must run, never skip.
const mustRun = !!process.env.CI && Number(process.versions.node.split('.')[0]) >= 22;
const skip = canDrive ? false : 'needs Chrome and Node 22+';
const opts = { skip, timeout: 120000 };
if (mustRun && !canDrive) test('Chrome is needed on CI\'s Node 22+', () => assert.fail('Chrome is needed on CI\'s Node 22+: this file must run there, not skip'));
dialogsFile();
// kit-1269: each check's viewer, opened on a page repainting every 100 ms. viewer() waits 2 s for a new
// socket's first frame; on about:blank (a Chrome just started, or the fresh one release() leaves) that frame
// comes late under load (past 2 s on CI), on a repainting page at once. A miss names what it waited for.
async function cast() {
  await ok(a, ['open', `${dsite.origin}/plain`]);
  return viewer().catch((e) => assert.fail(`the view's first frame, of /plain repainting every 100 ms: ${e.message}`));
}

test('H24 its words and default are cut, its address is masked, and nothing over the limits answers', opts, async () => {
  await up();
  await cast();
  const { c, qid, d } = await heldDialog('/hlong?token=hunter2');
  assert.deepEqual([d.text, d.default], [`${'w'.repeat(1999)}\ufffd`, 'v'.repeat(2000)]);
  assert.equal(d.url, `${dsite.origin}/hlong?token=•••`);
  c.send({ t: 'dialog', id: d.id });
  c.send({ t: 'dialog', id: d.id, accept: true, text: 'x'.repeat(10001) });
  c.send({ t: 'dialog', id: d.id, accept: true, text: 7 });
  await sleep(1500);
  assert.equal(dsite.answered, null, 'none of them answered it');
  c.send({ t: 'dialog', id: d.id, accept: true, text: 'y'.repeat(10000) });
  await pageGot(JSON.stringify('y'.repeat(10000)));
  await release(qid);
});

test('H15 a frame with no URL of its own asks under its page\'s name, not the one last opened by the agent', opts, async () => {
  await up();
  const c = await cast();
  dsite.go = false;
  dsite.answered = null;
  await ok(a, ['open', `${dsite.origin}/plain`]);
  const qid = await hold();
  await c.wait((m) => m.t === 'held' && m.qid === qid, 5000);
  c.send({ t: 'nav', url: `${dsite.origin}/hframe` });
  await c.wait((m) => m.t === 'url' && m.url.endsWith('/hframe'), 5000);
  const n = c.msgs.length;
  dsite.go = true;
  const d = await c.wait(isDialog, 5000, n);
  assert.equal(d.text, 'framed');
  assert.deepEqual([d.url, d.frame], [`${dsite.origin}/hframe`, true]);
  c.send({ t: 'dialog', id: d.id, accept: true });
  await pageGot('true');
  await release(qid);
});

test('H21 another site\'s frame, with no URL of its own, never asks as the page it is in', opts, async () => {
  await up();
  const c = await cast();
  dsite.go = false;
  dsite.answered = null;
  await ok(a, ['open', `${dsite.origin}/hembed?token=hunter2`]);
  const qid = await hold();
  const n = c.msgs.length;
  dsite.go = true;
  const d = await c.wait(isDialog, 5000, n);
  assert.deepEqual([d.text, d.url, d.frame], ['framed', `${dsite.origin}/hembed?token=•••`, true]);
  c.send({ t: 'dialog', id: d.id, accept: false });
  await pageGot('false');
  await release(qid);
});

test('H16 a page behind another asks, and the owner\'s answer reaches it', opts, async () => {
  await up();
  const c = await cast();
  dsite.go = false;
  dsite.answered = null;
  await ok(a, ['open', `${dsite.origin}/hpop`]);
  const b = /^(e\d+) button "Pop up"$/m.exec(await ok(a, ['snapshot']))?.[1];
  await ok(a, ['click', b]);
  await within(5000, async () => JSON.parse(await ok(a, ['tabs'])).tabs.some((t) => t.active && t.url.endsWith('/plain')), 'the popup in front');
  const qid = await hold();
  const n = c.msgs.length;
  dsite.go = true;
  const d = await c.wait(isDialog, 8000, n);
  assert.deepEqual([d.text, d.url], ['behind', `${dsite.origin}/hpop`]);
  c.send({ t: 'dialog', id: d.id, accept: true });
  await pageGot('true');
  await release(qid);
});

test('H17 an answer dropped on a failed read leaves the dialog up, and the next one counts', opts, async () => {
  const flag = path.join(os.tmpdir(), `${MARK}-fails`);
  await browser(a, ['stop']);
  await allow({ DEVTEAM_TEST_BROWSER_VIEW_READ_FAILS: flag });
  await cast();
  const { c, qid, d } = await heldDialog();
  fs.writeFileSync(flag, '');
  try { c.send({ t: 'dialog', id: d.id, accept: true }); await sleep(2000); } finally { fs.rmSync(flag, { force: true }); }
  assert.equal(dsite.answered, null, 'the first is dropped');
  c.send({ t: 'dialog', id: d.id, accept: true });
  await pageGot('true');
  await release(qid);
  await browser(a, ['stop']);
});

// the renderers below this test's own Chrome, from its state file's pid
const renderersOf = (root) => {
  const kids = (p) => fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x)).filter((x) => { try { const st = cliRead(fs.readFileSync, fs, `/proc/${x}/stat`, 'utf8'); return Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]) === p; } catch { return false; } }).map(Number);
  const all = (p) => kids(p).flatMap((k) => [k, ...all(k)]);
  return all(root).filter((p) => { try { return cliRead(fs.readFileSync, fs, `/proc/${p}/cmdline`, 'utf8').includes('--type=renderer'); } catch { return false; } });
};
test('H25 its page gone, the view is told it ended', { ...opts, skip: !canDrive ? 'needs Chrome and Node 22+' : fs.existsSync('/proc') ? false : 'needs /proc' }, async () => {
  await up();
  await cast();
  const { c, qid, d, n } = await heldDialog();
  const pids = renderersOf(readState(a).chrome_pid);
  assert.ok(pids.length > 0);
  for (const pid of pids) try { process.kill(pid, 'SIGKILL'); } catch {}
  const e = await c.wait((m) => m.t === 'dialog_end', 5000, n);
  assert.equal(e.id, d.id);
  c.send({ t: 'dialog', id: d.id, accept: true });
  await sleep(500);
  assert.equal(dsite.answered, null);
  await release(qid);
});

test('H10 the view page itself, in real Chrome: the owner presses OK and the page in the browser gets true', opts, async () => {
  await up();
  s1Close();
  const chrome = await openChrome();
  try {
    const p = await chrome.newPage();
    await p.send('Page.enable');
    const origin = `http://127.0.0.1:${readState(a).view_port}`;
    await p.send('Page.navigate', { url: `${origin}/` });
    // the view loaded before the first read (kit-920): Page.navigate answers once the page commits, while
    // #chip may not be parsed yet, and a read in a context the navigation replaces throws; those retry
    await within(30000, () => p.ev(`location.origin === ${JSON.stringify(origin)} && document.readyState === 'complete'`).catch(() => false), 'the view page loaded');
    await within(10000, () => p.ev(`document.getElementById('chip').textContent === 'Live'`), 'the view live');
    dsite.go = false;
    dsite.answered = null;
    await ok(a, ['open', `${dsite.origin}/hconfirm`]);
    const qid = await hold();
    dsite.go = true;
    await within(8000, () => p.ev(`document.getElementById('ask').open`), 'the dialog in the view');
    assert.equal(await p.ev(`document.getElementById('ask-said').textContent`), TEXT.later);
    await within(5000, () => p.ev(`!document.getElementById('ask-yes').disabled`), 'OK armed');
    const r = await p.ev(`(() => { const b = document.getElementById('ask-yes').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, ...r, button: 'left', clickCount: 1 });
    await pageGot('true');
    await within(3000, () => p.ev(`!document.getElementById('ask').open`), 'taken down');
    await release(qid);
    p.close();
  } finally { await chrome.close(); }
});
