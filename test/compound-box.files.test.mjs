// kit-711: one compound text box everywhere on the dashboard (design question-threads.md, The text box; owner D5,
// E1). Each owner text field is one bordered box (.cbox) holding its textarea, kit-171's file pills and a bottom
// row (.cbar) with the paperclip and the hint "⌘↵ to send" ("Ctrl+↵ to send" off macOS), the main button outside
// it to its right, bottom-aligned (.cb-row). Cmd+Enter (macOS) or Ctrl+Enter (elsewhere) presses that button;
// Enter and Shift+Enter are new lines. A box starts one line tall (34 px) and grows to 160 px, then scrolls. A
// secret's box reads a file into the field in the browser and never uploads it.
// Real headless Chrome over a real dashboard (a threads fixture, DEVTEAM_BOX=off, so POST /upload is the
// laptop's route). The page's fetch is wrapped only to record what it posts.
// Run: /usr/local/bin/node --test --test-concurrency=2 test/compound-box.test.mjs (Node 22: on 18 the Chrome
// tests skip)
// This file (kit-1207): T2, split from compound-box.test.mjs in three parts, on its own setup (T2 answers
// the Overrule and resolves TR, which T1 and T3 read), in a file-level before (test/lib/kit-1207-compound-box.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, CTRL, X, P, A, B, C, pills, posts, ownerTurns, attach, compoundBoxFile } from './lib/kit-1207-compound-box.mjs';

compoundBoxFile({ files: true });

test("compound box files: the paperclip and a drop add pills through upload; × removes one; the reply, the overrule and the resolve post the rest; a secret never uploads (part 1 of 3: two chosen and one dropped, the Overrule's files)", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  await t.test('compound box files: two chosen and one dropped are three pills; × removes one; the reply posts the other two', async () => {
    await P.go(`#talk/${X.T}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.T)}`, "T's card");
    await attach('#tl-c-text', `tl:${X.T}`);
    await P.setFiles(`.cbox:has(#tl-c-text) input[type=file][data-cb-file]`, [A, B]);
    await P.p.ev(`window.__drop(document.querySelector('#tl-c-text').closest('.cbox'), [{ name: 'c.txt', text: 'charlie' }])`);
    await P.soon(`document.querySelectorAll('.cbox:has(#tl-c-text) .att-pill[data-pill-state="ok"]').length === 3`, 'three pills taken');
    assert.deepEqual((await pills('#tl-c-text')).sort(), ['ok a.txt', 'ok b.txt', 'ok c.txt']);
    assert.equal(await P.p.ev('window.__ups.length'), 3, 'each file uploaded once');
    await P.p.ev(`[...document.querySelectorAll('.cbox:has(#tl-c-text) .att-pill')].find((x) => x.textContent.includes('b.txt')).querySelector('[data-pill-remove]').click()`);
    assert.deepEqual((await pills('#tl-c-text')).sort(), ['ok a.txt', 'ok c.txt'], '× removes one');
    await P.p.ev(`(() => { const f = document.getElementById('tl-c-text'); f.focus(); f.value = 'with two files'; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await P.enter(CTRL);
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/thread-say')`, 'the reply posted');
    assert.deepEqual((await posts('/api/thread-say')).map((b) => [b.text, b.files.map((f) => f.name).sort()]), [['with two files', ['a.txt', 'c.txt']]]);
    await P.soon(`document.querySelectorAll('.cbox:has(#tl-c-text) .att-pill').length === 0`, 'the box empty again');
    const end = Date.now() + 20000;
    while (!ownerTurns(X.T).some((u) => u.text === 'with two files') && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(ownerTurns(X.T).find((u) => u.text === 'with two files')?.files?.map((f) => f.name).sort(), ['a.txt', 'c.txt'], "the server's turn has both");
  });

  await t.test("compound box files: the Overrule field's files go with the owner's answer", async () => {
    await P.card(`answered:${X.Q.over}`, `a-${X.Q.over}`, 'resolved');
    const field = `[id="a-${X.Q.over}"] textarea[data-overrule="${X.Q.over}"]`, box = `[id="a-${X.Q.over}"] .cbox:has(textarea[data-overrule="${X.Q.over}"])`;
    await P.soon(`!!document.querySelector(${J(field)})`, 'the overrule box');
    await attach(field, `ov:${X.Q.over}`, box);
    await P.setFiles(`${box} input[type=file][data-cb-file]`, [A]);
    await P.soon(`document.querySelectorAll(${J(`${box} .att-pill[data-pill-state="ok"]`)}).length === 1`, 'the pill taken');
    await P.p.ev(`(() => { const f = document.querySelector(${J(field)}); f.focus(); f.value = 'Neither'; })()`);
    await P.enter(CTRL);
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/answer' && JSON.parse(x.body).id === ${J(X.Q.over)})`, 'the overrule posted');
    const body = (await posts('/api/answer')).find((b) => b.id === X.Q.over);
    assert.deepEqual([body.answer, body.choice, body.files?.map((f) => f.name)], ['Neither', null, ['a.txt']], 'the answer posts the file');
    const end = Date.now() + 20000;
    const line = () => X.log().filter((l) => l.id === X.Q.over && l.answer === 'Neither').pop();
    while (!line() && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(line()?.files?.map((f) => f.name), ['a.txt'], "the answer line keeps the file");
  });
});

test('compound box files: the paperclip and a drop add pills through upload; × removes one; the reply, the overrule and the resolve post the rest; a secret never uploads (part 2 of 3: the resolve, a refused turn, past 300 bytes)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  await t.test('compound box files: the resolve box posts its files as a turn, then resolves (ruling m-20261130-011910780)', async () => {
    await P.go(`#talk/${X.TR}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.TR)}`, "TR's card");
    await P.p.ev(`document.querySelector('[data-tl-resolve]').click()`);
    await P.soon(`!!document.getElementById('tl-outcome')`, 'the resolve form');
    await attach('#tl-outcome', `res:${X.TR}`);
    await P.setFiles(`.cbox:has(#tl-outcome) input[type=file][data-cb-file]`, [C]);
    await P.soon(`document.querySelectorAll('.cbox:has(#tl-outcome) .att-pill[data-pill-state="ok"]').length === 1`, 'the pill taken');
    await P.p.ev(`(() => { const f = document.getElementById('tl-outcome'); f.focus(); f.value = 'Closed with the log'; })()`);
    await P.enter(CTRL);
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/thread-resolve')`, 'the resolve posted');
    const order = await P.p.ev(`window.__posts.filter((x) => ['/api/thread-say', '/api/thread-resolve'].includes(x.url) && JSON.parse(x.body).id === ${J(X.TR)}).map((x) => [x.url, JSON.parse(x.body)])`);
    assert.deepEqual(order.map(([u, b]) => [u, b.files?.map((f) => f.name) ?? null, b.outcome ?? b.text]), [['/api/thread-say', ['c.txt'], 'Closed with the log'], ['/api/thread-resolve', null, 'Closed with the log']]);
  });

  await t.test('compound box files: a refused turn resolves nothing, and the form keeps the outcome and the pill', async () => {
    await P.go(`#talk/${X.TR2}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.TR2)}`, "TR2's card");
    await P.p.ev(`document.querySelector('[data-tl-resolve]').click()`);
    await P.soon(`!!document.getElementById('tl-outcome')`, 'the resolve form');
    await attach('#tl-outcome', `res:${X.TR2}`);
    await P.setFiles(`.cbox:has(#tl-outcome) input[type=file][data-cb-file]`, [C]);
    await P.soon(`document.querySelectorAll('.cbox:has(#tl-outcome) .att-pill[data-pill-state="ok"]').length === 1`, 'the pill taken');
    await P.p.ev(`(() => { window.__failSay = true; const f = document.getElementById('tl-outcome'); f.focus(); f.value = 'Closed, but refused'; })()`);
    await P.enter(CTRL);
    await P.soon(`window.__refused.some((b) => b.id === ${J(X.TR2)})`, 'the turn refused');
    await P.soon(`document.getElementById('tl-outcome')?.value === 'Closed, but refused' && document.querySelectorAll('.cbox:has(#tl-outcome) .att-pill[data-pill-state="ok"]').length === 1`, 'the form open again with the outcome and the pill');
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual(await posts('/api/thread-resolve').then((l) => l.filter((b) => b.id === X.TR2)), [], 'no thread-resolve after a refused turn');
    assert.equal(await P.p.ev(`TL.threads.find((x) => x.id === ${J(X.TR2)})?.status`), 'open', 'the thread still open');
  });

  await t.test('compound box files: past 300 bytes nothing is posted and #e-tl says why', async () => {
    await P.go(`#talk/${X.TR3}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.TR3)}`, "TR3's card");
    await P.p.ev(`document.querySelector('[data-tl-resolve]').click()`);
    await P.soon(`!!document.getElementById('tl-outcome')`, 'the resolve form');
    // 200 two-byte letters: 400 bytes, and the box has no maxlength to stop them
    await P.p.ev(`(() => { const f = document.getElementById('tl-outcome'); f.focus(); f.value = '\u00e9'.repeat(200); f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    // the button is off past 300 bytes; the press itself refuses too, so it is turned on by hand
    await P.p.ev(`(() => { const b = document.querySelector('[data-tl-resolve-go]'); b.disabled = false; b.click(); })()`);
    await P.soon(`document.getElementById('e-tl')?.textContent === 'An outcome is at most 300 bytes: shorten it.'`, 'the error says why');
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual(await posts('/api/thread-resolve').then((l) => l.filter((b) => b.id === X.TR3)), [], 'no thread-resolve past 300 bytes');
    assert.equal(await P.p.ev(`TL.threads.find((x) => x.id === ${J(X.TR3)})?.status`), 'open', 'the thread still open');
    assert.equal(await P.p.ev(`document.getElementById('tl-outcome')?.value`), '\u00e9'.repeat(200), 'the words stay in the box');
  });
});

test("compound box files: the paperclip and a drop add pills through upload; × removes one; the reply, the overrule and the resolve post the rest; a secret never uploads (part 3 of 3: View's paperclip, the text paste, the secret box)", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  await t.test('compound box files: at View, a paperclip in a box that takes files opens nothing', async () => {
    const KEY = `textarea[data-secret="${X.Q.secret}:KEY"]`;
    const toast = `(() => { const e = document.getElementById('view-only-toast'); return !!e && !e.hidden; })()`;
    await P.go(`#talk/${X.T}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.T)}`, "T's card");
    // View only, held across the polls (each read sets it from the server's answer)
    await P.p.ev(`(window.__vo = viewOnly, viewOnly = () => window.__vo('view'), viewOnly(), true)`);
    try {
      const before = await P.p.ev('window.__choosers.length');
      assert.equal(await P.p.ev(toast), false, 'no toast yet');
      await P.p.click('.cbox:has(#tl-c-text) > .cbar [data-cb-clip]');
      await P.soon(toast, 'the View only toast');
      assert.equal(await P.p.ev('window.__choosers.length'), before, "the reply box's paperclip opens no chooser at View");
      // a secret's box reads its file in, like typing in the field
      await P.card(`q:${X.Q.secret}`, `q-${X.Q.secret}`);
      await attach(KEY, `${X.Q.secret}:KEY`);
    } finally {
      await P.p.ev(`(viewOnly = () => window.__vo(null), viewOnly(), viewOnly = window.__vo, true)`);
    }
    await P.go(`#talk/${X.T}`, `!!document.getElementById('tl-c-text') && document.getElementById('tl-card')?.dataset.key === ${J(X.T)} && !document.body.classList.contains('view-only')`, "T's card, not View only");
    await attach('#tl-c-text', `tl:${X.T}`);
  });

  await t.test("compound box files: a text paste into a secret is the browser's", async () => {
    await P.card(`q:${X.Q.secret}`, `q-${X.Q.secret}`);
    const KEY = `textarea[data-secret="${X.Q.secret}:KEY"]`;
    const ups = await P.p.ev('window.__ups.length');
    const r = await P.p.ev(`(() => { const f = document.querySelector(${J(KEY)}); f.focus(); f.value = 'typed'; const dt = new DataTransfer(); dt.setData('text/plain', 'typed'); return { kinds: [...dt.types], files: dt.files.length, free: f.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt })) }; })()`);
    assert.deepEqual(r, { kinds: ['text/plain'], files: 0, free: true }, 'a paste of only text is not prevented');
    await new Promise((res) => setTimeout(res, 500));
    assert.equal(await P.p.ev(`document.querySelector(${J(KEY)}).value`), 'typed', 'the field as pasted, no file read in');
    assert.equal(await P.p.ev('window.__ups.length'), ups, 'nothing uploaded');
  });

  await t.test('compound box files: a secret box reads the file into the field and never uploads (paperclip, drop, paste)', async () => {
    await P.card(`q:${X.Q.secret}`, `q-${X.Q.secret}`);
    const ups = await P.p.ev('window.__ups.length');
    const KEY = `textarea[data-secret="${X.Q.secret}:KEY"]`, CERT = `input[type=file][data-secret="${X.Q.secret}:CERT"]`;
    const SECRET = X.file('key.txt', 's3cret-from-a-file');
    // a drag over a box that takes files is taken today (the control); a secret's box takes it the same way
    assert.deepEqual(await P.p.ev(`window.__over(document.querySelector(${J(`#th-inbox [id="q-${X.Q.card}"] textarea[data-q]`)}).closest('.dropbox'))`), { prevented: true, over: true }, 'a drag over the Inbox note is taken');
    // the text secret: the paperclip's file, then a drop, then a paste, each read in as text
    await attach(KEY, `${X.Q.secret}:KEY`);
    await P.setFiles(`.cbox:has(${KEY}) input[type=file][data-cb-file]`, [SECRET]);
    await P.soon(`document.querySelector(${J(KEY)}).value === 's3cret-from-a-file'`, "the paperclip's file read into the field");
    await P.p.ev(`(() => { const f = document.querySelector(${J(KEY)}); f.value = ''; window.__drop(f.closest('.cbox'), [{ name: 'd.txt', text: 'dropped-secret' }]); })()`);
    await P.soon(`document.querySelector(${J(KEY)}).value === 'dropped-secret'`, 'a dropped file read in');
    assert.deepEqual(await P.p.ev(`window.__over(document.querySelector(${J(KEY)}).closest('.cbox'))`), { prevented: true, over: true }, "a drag over the text secret's box is taken");
    await P.p.ev(`(() => { const f = document.querySelector(${J(KEY)}); f.value = ''; f.focus(); window.__paste(f, [{ name: 'p.txt', text: 'pasted-secret' }]); })()`);
    await P.soon(`document.querySelector(${J(KEY)}).value === 'pasted-secret'`, 'a pasted file read in');
    // the file secret: each way sets its field's file
    await attach(CERT, `${X.Q.secret}:CERT`);
    await P.setFiles(CERT, [A]);
    await P.soon(`document.querySelector(${J(CERT)}).files[0]?.name === 'a.txt'`, "the paperclip's file is the field's");
    await P.p.ev(`window.__drop(document.querySelector(${J(CERT)}).closest('.cbox'), [{ name: 'cert.pem', text: 'CERTBYTES' }])`);
    await P.soon(`document.querySelector(${J(CERT)}).files[0]?.name === 'cert.pem'`, "a dropped file is the field's");
    assert.deepEqual(await P.p.ev(`window.__over(document.querySelector(${J(CERT)}).closest('.cbox'))`), { prevented: true, over: true }, "a drag over the file secret's box is taken");
    await P.p.ev(`(() => { const b = document.querySelector(${J(CERT)}).closest('.cbox'); b.querySelector('[data-cb-clip]').focus(); window.__paste(b.querySelector('[data-cb-clip]'), [{ name: 'pasted.pem', text: 'PASTEDCERT' }]); })()`);
    await P.soon(`document.querySelector(${J(CERT)}).files[0]?.name === 'pasted.pem'`, "a pasted file is the field's");
    assert.equal(await P.p.ev('window.__ups.length'), ups, 'no POST /upload for a secret');
    assert.equal(await P.p.ev(`document.querySelectorAll(${J(`[id="q-${X.Q.secret}"] .att-pill`)}).length`), 0, 'no pill');
    // posted as today: the text as typed, the file's bytes as base64
    await P.p.ev(`document.querySelector('[data-post-secrets="${X.Q.secret}"]').click()`);
    await P.soon(`(window.__posts ?? []).some((x) => JSON.parse(x.body)?.values)`, 'the secrets posted');
    const sent = (await P.p.ev('window.__posts.map((x) => JSON.parse(x.body)).filter((b) => b.values)'))[0];
    assert.deepEqual(sent.values, { KEY: 'pasted-secret', CERT: { b64: Buffer.from('PASTEDCERT').toString('base64') } });
  });
});
