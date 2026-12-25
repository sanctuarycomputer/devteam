// A page's confirm, prompt or beforeunload while the owner has the browser (kit-770): shown in the view,
// and the owner's own answer is the one the page gets. Each check is the spec's, named by its id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { a, ok, viewer, ws, within, readState, sleep } from './lib/browser-view-fixture.mjs';
import { TEXT, dsite, dialogsFile, up, later, isDialog, hold, release, heldDialog, pageGot } from './lib/browser-dialogs-fixture.mjs';

// CI's Node 22 and 24 jobs have Chrome: there the file must run, never skip.
const mustRun = !!process.env.CI && Number(process.versions.node.split('.')[0]) >= 22;
const skip = canDrive ? false : 'needs Chrome and Node 22+';
const opts = { skip, timeout: 120000 };
if (mustRun && !canDrive) test('Chrome is needed on CI\'s Node 22+', () => assert.fail('Chrome is needed on CI\'s Node 22+: this file must run there, not skip'));
dialogsFile();

for (const accept of [true, false]) test(`H1 during a handover a confirm is shown in the view, and the owner's ${accept ? 'OK' : 'Cancel'} is what the page receives`, opts, async () => {
  const { c, qid, d, n } = await heldDialog();
  assert.equal(d.kind, 'confirm');
  assert.equal(d.text, TEXT.later);
  assert.deepEqual([d.url, d.frame], [`${dsite.origin}/hconfirm`, undefined]);
  await sleep(1500);
  assert.equal(dsite.answered, null, 'nothing answers it before the owner');
  c.send({ t: 'dialog', id: d.id, accept });
  await pageGot(String(accept));
  await c.wait((m) => m.t === 'dialog_end' && m.id === d.id, 3000, n);
  assert.deepEqual(c.bad, []);
  await release(qid);
});

for (const [name, answer, got] of [['OK with text', { accept: true, text: 'owner words' }, '"owner words"'], ['Cancel', { accept: false, text: 'ignored' }, 'null']]) test(`H2 during a handover the owner's prompt answer is what the page receives: ${name}`, opts, async () => {
  const { c, qid, d } = await heldDialog('/hprompt');
  assert.deepEqual([d.kind, d.text, d.default], ['prompt', TEXT.prompt, 'typed by default']);
  c.send({ t: 'dialog', id: d.id, ...answer });
  await pageGot(got);
  await release(qid);
});

test('H3 during a handover the owner answers a beforeunload: Stay keeps the page, Leave goes on', opts, async () => {
  await up();
  const c = await viewer();
  await ok(a, ['open', `${dsite.origin}/hleave`]);
  const qid = await hold();
  await c.wait((m) => m.t === 'held' && m.qid === qid, 5000);
  c.send({ t: 'mouse', type: 'click', x: 20, y: 20, button: 'left', clicks: 1 }); // sticky activation
  await sleep(500);
  const seen = async (accept) => {
    const n = c.msgs.length;
    c.send({ t: 'nav', url: `${dsite.origin}/plain` });
    const d = await c.wait(isDialog, 5000, n);
    assert.equal(d.kind, 'beforeunload');
    c.send({ t: 'dialog', id: d.id, accept });
    return n;
  };
  const n = await seen(false);
  await sleep(1500);
  assert.ok(!c.msgs.slice(n).some((m) => m.t === 'url' && m.url.endsWith('/plain')), 'Stay keeps the page');
  const n2 = await seen(true);
  await c.wait((m) => m.t === 'url' && m.url.endsWith('/plain'), 5000, n2);
  await release(qid);
});

test('H4 an answer reaches only the dialog it names, once', opts, async () => {
  dsite.keys = [];
  const { c, qid, d } = await heldDialog('/hkeys');
  c.send({ t: 'dialog', id: 'd-0000000000000000', accept: true });
  c.send({ t: 'dialog', id: d.id, accept: 'true' });
  c.send({ t: 'dialog', id: d.id, accept: true, extra: 1 });
  c.send({ t: 'key', type: 'press', key: 'z', code: 'KeyZ', text: 'z' });
  await sleep(1500);
  assert.equal(dsite.answered, null, 'none of them answered it');
  c.send({ t: 'dialog', id: d.id, accept: false });
  c.send({ t: 'dialog', id: d.id, accept: true });
  await pageGot('false');
  await sleep(500);
  assert.deepEqual(dsite.keys, [], 'what was typed while it was up never lands');
  c.send({ t: 'key', type: 'press', key: 'y', code: 'KeyY', text: 'y' });
  await within(3000, () => dsite.keys.includes('y'), 'a key after the answer');
  await release(qid);
});

test('H7 a viewer who connects later is shown it, and can answer it', opts, async () => {
  const { c, qid, d } = await heldDialog();
  c.close();
  await sleep(2000);
  assert.equal(dsite.answered, null, 'no viewer: it waits');
  const c2 = await ws(readState(a).view_port);
  const again = await c2.wait(isDialog, 5000);
  assert.deepEqual(again, d);
  c2.send({ t: 'dialog', id: d.id, accept: true });
  await pageGot('true');
  c2.close();
  await release(qid);
});
