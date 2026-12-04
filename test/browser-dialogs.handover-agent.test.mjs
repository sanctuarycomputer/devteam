// kit-1207: H8, H9, H11, H19, H22 of browser-dialogs.handover.test.mjs, split for time.
// A page's confirm, prompt or beforeunload while the owner has the browser (kit-770): shown in the view,
// and the owner's own answer is the one the page gets. Each check is the spec's, named by its id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { a, browser, ok, viewer, ws, readState, sleep } from './lib/browser-view-fixture.mjs';
import { MARK, TEXT, dsite, dialogsFile, up, later, asked, LATER, isDialog, hold, release, heldDialog, pageGot, allow, byHand } from './lib/browser-dialogs-fixture.mjs';

// CI's Node 22 and 24 jobs have Chrome: there the file must run, never skip.
const mustRun = !!process.env.CI && Number(process.versions.node.split('.')[0]) >= 22;
const skip = canDrive ? false : 'needs Chrome and Node 22+';
const opts = { skip, timeout: 120000 };
if (mustRun && !canDrive) test('Chrome is needed on CI\'s Node 22+', () => assert.fail('Chrome is needed on CI\'s Node 22+: this file must run there, not skip'));
dialogsFile();

test('H8 outside a handover, and after one, a confirm is Cancel at once and the view is sent nothing', opts, async () => {
  const { c, qid, d } = await heldDialog();
  c.send({ t: 'dialog', id: d.id, accept: true });
  await pageGot('true');
  await release(qid);
  const c2 = await viewer();
  await later();
  const n = c2.msgs.length;
  await asked();
  assert.ok(!c2.msgs.slice(n).some(isDialog));
  const s = await ok(a, ['snapshot']);
  assert.ok(s.split('\n').includes(LATER), s);
});

test('H9 the owner\'s dialog and its answer never reach the agent', opts, async () => {
  const { c, qid, d } = await heldDialog('/hprompt');
  c.send({ t: 'dialog', id: d.id, accept: true, text: `${MARK} secret` });
  await pageGot(JSON.stringify(`${MARK} secret`));
  const st = await ok(a, ['status']);
  await release(qid);
  const s = await ok(a, ['snapshot']);
  for (const x of [st, s]) assert.ok(!x.includes(TEXT.prompt) && !x.includes('secret'), x);
});

test('H11 an alert during a handover is still OK at once, and reaches neither the view nor the agent', opts, async () => {
  await up();
  const c = await viewer();
  dsite.go = false;
  dsite.answered = null;
  await ok(a, ['open', `${dsite.origin}/halert`]);
  const qid = await hold();
  const n = c.msgs.length;
  dsite.go = true;
  await pageGot('went-on');
  assert.ok(!c.msgs.slice(n).some(isDialog));
  const st = await ok(a, ['status']);
  await release(qid);
  const s = await ok(a, ['snapshot']);
  for (const x of [st, s]) assert.ok(!x.includes(TEXT.alert), x);
});

for (const [what, m] of [['an address', () => ({ t: 'nav', url: `${dsite.origin}/plain` })], ['Back', () => ({ t: 'back' })], ['a paste', () => ({ t: 'paste', text: 'pasted' })]]) test(`H19 ${what} sent while a confirm is up neither answers it nor lands after it`, opts, async () => {
  await up();
  dsite.keys = [];
  dsite.plain = 0;
  const { c, qid, d } = await heldDialog('/hkeys');
  c.send(m());
  await sleep(1500);
  assert.equal(dsite.answered, null, 'it stays up');
  c.send({ t: 'dialog', id: d.id, accept: true });
  await pageGot('true');
  await sleep(1000);
  assert.deepEqual([dsite.keys, dsite.plain], [[], 0], 'nothing lands');
  await release(qid);
});

test('H22 an answer right after the ask counts, whenever the hold was last read', opts, async () => {
  await browser(a, ['stop']);
  await allow({ DEVTEAM_TEST_BROWSER_WATCH_MS: '60000' });
  const c = await viewer();
  dsite.go = false;
  dsite.answered = null;
  await ok(a, ['open', `${dsite.origin}/hconfirm`]);
  const second = await ws(readState(a).view_port); // its connect reads the log: no hold yet
  await second.wait((m) => m.t === 'bye', 3000);
  const n = c.msgs.length;
  const qid = byHand();
  dsite.go = true;
  const d = await c.wait(isDialog, 5000, n);
  c.send({ t: 'dialog', id: d.id, accept: true });
  await pageGot('true');
  await release(qid);
  await browser(a, ['stop']);
});
