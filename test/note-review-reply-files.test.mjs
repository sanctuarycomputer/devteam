// kit-1538: the note-review card's reply box (note-rounds' nrItem, textarea[data-nr-text]) is the compound box every
// other owner text box is (kit-711's compoundBox): one border holding the field, kit-171's pills, the paperclip and the
// send key's hint, so a pasted image (kit-691's paste listener) or a dropped file is a pill that uploads at once and
// goes with the reply, as the Inbox answer box's does. Its key is nr:<the note's thread id>.
// Headless Chrome on kit-145's harness (fixtures/artifact-notes-viewer/kit.mjs): the pricing artifact, its notes, and
// /api/threads and POST /api/<action> stubbed in the page; POST /upload is the dashboard's real route.
// Run: env -u TMUX HOME=$(mktemp -d) /usr/local/bin/node --test --test-concurrency=2 test/note-review-reply-files.test.mjs
// (Node 22: on 18 it skips), every DEVTEAM_* unset.
// kit-1676: the apps tree's copy. C1 writes fileUrl's /upload/<folder>/<name> itself: the app has no fileUrl on window.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, VIEWER_UP } from './fixtures/artifact-viewer/harness.mjs';
import { notes, ROW } from './fixtures/artifact-notes-viewer/kit.mjs';

// kit-938's fake, r01: one hand-over (round M); the trial note with plan-pricing, the plans note resolved
const M = 'm-20261126-101001000-owner';
const KEY_M = `m:${M}`;
const inM = (pin, row) => ({ ...row, round: M, pin });
const RESOLVED = { status: 'resolved', resolved_at: '2026-11-26T10:21:00.000Z', outcome: 'done' };

// The page's side: each POST /upload's name (held window.__upWait ms first), a 2x2 PNG, a paste of one as Chrome's
// screenshot paste gives it (a PNG named image.png, no text), a file dropped, a box's pills, and files put under a key.
const HELPERS = `(() => {
  if (window.__nrHelpers) return true;
  window.__nrHelpers = true;
  window.__ups = []; window.__upWait = 0; window.__upFail = false;
  const f0 = window.fetch;
  window.fetch = async (u, o) => {
    const url = new URL(u instanceof Request ? u.url : String(u), location.href);
    if (String(o?.method || 'GET').toUpperCase() === 'POST' && url.pathname === '/upload') { window.__ups.push(url.searchParams.get('name')); if (window.__upWait) await new Promise((r) => setTimeout(r, window.__upWait)); if (window.__upFail) return new Response(JSON.stringify({ error: 'too big here' }), { status: 413, headers: { 'content-type': 'application/json' } }); }
    return f0(u, o);
  };
  window.__png = async (name) => { const c = document.createElement('canvas'); c.width = 2; c.height = 2; c.getContext('2d').fillRect(0, 0, 1, 1); const b = await new Promise((r) => c.toBlob(r, 'image/png')); return new File([b], name, { type: 'image/png' }); };
  window.__pasteAt = async (sel, pdf = false) => { const el = document.querySelector(sel); el.focus(); const dt = new DataTransfer(); dt.items.add(pdf ? new File(['%PDF-1.4 a page'], 'a.pdf', { type: 'application/pdf' }) : await window.__png('image.png')); const e = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }); el.dispatchEvent(e); return e.defaultPrevented; };
  window.__dropAt = async (sel) => { const el = document.querySelector(sel); const dt = new DataTransfer(); dt.items.add(await window.__png('dropped.png')); for (const k of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt })); return true; };
  window.__pills = (sel) => [...(document.querySelector(sel)?.closest('.cbox')?.querySelectorAll('.att-pill') ?? [])].map((x) => x.dataset.pillState + ' ' + x.querySelector('.pill-name').textContent);
  window.__put = async (key, name = 'shot.png') => { addFiles(key, [await window.__png(name)]); return true; };
  return true;
})()`;

test('the note-review reply box takes a pasted image as a pill, uploads it and sends it with the reply (kit-1538)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const X = await notes(t, 'note-review-reply-files');
  const { sub, N, tabOf, has, acts } = X;
  const ROWS = { [N.trial]: inM(1, ROW.C1()), [N.plans]: inM(2, { ...ROW.C1(), ...RESOLVED }) };
  const box = (id) => `#nr-card textarea[data-nr-text="${id}"]`;
  const key = (id) => `nr:${id}`;
  // the files under a key, as kit-171 keeps them
  const under = (id) => `(ATTACH.get(${J(key(id))}) || []).map((p) => ({ state: p.state, name: p.sendName || p.name, path: p.path, bytes: p.bytes }))`;
  const uploaded = (id) => `(ATTACH.get(${J(key(id))}) || []).length > 0 && (ATTACH.get(${J(key(id))}) || []).every((p) => p.state === 'ok')`;
  const err = `(document.getElementById('e-nr')?.textContent ?? '')`;
  // the round's card up on the stage, the helpers in, thread-say answered ok unless a case says otherwise
  async function cardUp() {
    const V = await tabOf(ROWS, '#library?th=threads');
    await V.p.ev(HELPERS);
    await V.p.ev(`(window.__replies['thread-say'] = { body: { ok: true, out: '' } }, window.__replies['thread-reopen'] = { body: { ok: true, out: '' } }, true)`);
    await V.soon(`!!document.querySelector('[data-nr-row="${KEY_M}"]')`, "setup: the round's row");
    await V.p.click(`[data-nr-row="${KEY_M}"]`);
    await V.soon(`${VIEWER_UP} && TS.ready && TS.at === 'plan-pricing'`, "setup: the viewer on the round's version");
    await has(V, '#nr-card', "setup: the round's card");
    await V.soon(`!!document.querySelector(${J(box(N.trial))}) && !!document.querySelector(${J(box(N.plans))})`, 'setup: both reply boxes');
    return V;
  }
  const V = await cardUp();
  const clear = async () => { await V.p.ev(`(() => { for (const id of ${J([N.trial, N.plans])}) { ATTACH.delete('nr:' + id); drawPills('nr:' + id); unflash('press:tl:' + id); const f = document.querySelector('#nr-card textarea[data-nr-text="' + id + '"]'); if (f) f.value = ''; } NR.err = ''; window.__posts.length = 0; window.__upWait = 0; window.__upFail = false; NR.retry = null; window.__replies['thread-say'] = { body: { ok: true, out: '' } }; nrDraw(); return true; })()`); };

  await sub('C4: each reply box is a compound box: in .cbox.dropbox keyed nr:<id>, with its pills row, the paperclip and the send hint; a dropped file is a pill', async () => {
    await clear();
    const shape = await V.p.ev(`[${J(N.trial)}, ${J(N.plans)}].map((id) => { const b = document.querySelector('#nr-card textarea[data-nr-text="' + id + '"]')?.closest('.cbox.dropbox'); return b ? [b.dataset.drop, !!b.querySelector(':scope > .pills'), !!b.querySelector(':scope > .cbar [data-cb-clip]'), !!b.querySelector(':scope > .cbar .cb-hint')] : null; })`);
    assert.deepEqual(shape, [[key(N.trial), true, true, true], [key(N.plans), true, true, true]], `each box: its key, pills row, paperclip and hint: ${J(shape)}`);
    // Send is the box's main button: in its row, to the box's right, bottom-aligned (the owner's rule; final-1 F1)
    const place = await V.p.ev(`[${J(N.trial)}, ${J(N.plans)}].map((id) => { const b = document.querySelector('#nr-card textarea[data-nr-text="' + id + '"]')?.closest('.cbox'); const s = b?.closest('.cb-row')?.querySelector(':scope > button[data-nr-send="' + id + '"]'); if (!b || !s) return null; const r = b.getBoundingClientRect(), q = s.getBoundingClientRect(); return [q.left >= r.right - 0.5, Math.abs(q.bottom - r.bottom) <= 1]; })`);
    assert.deepEqual(place, [[true, true], [true, true]], `each Send right of its box and level with its bottom: ${J(place)}`);
    await V.p.ev(`__dropAt(${J(box(N.trial))})`);
    assert.ok(await V.settle(`__pills(${J(box(N.trial))}).some((x) => x === 'ok dropped.png')`, 10000), `a dropped file is a taken pill in the box: ${J(await V.p.ev(`__pills(${J(box(N.trial))})`))}`);
  });

  await sub('C1: a pasted image in the reply box is taken from the browser, shown as a pill and uploaded to the dashboard', async () => {
    await clear();
    const n = await V.p.ev('window.__ups.length');
    const prevented = await V.p.ev(`__pasteAt(${J(box(N.trial))})`);
    assert.equal(prevented, true, 'the paste is the page\'s (its image a file), not the browser\'s');
    assert.ok(await V.settle(`__pills(${J(box(N.trial))}).some((x) => /^ok pasted-\\d{8}-\\d{6}\\.png$/.test(x))`, 10000), `the image is a taken pill named pasted-<stamp>.png: ${J(await V.p.ev(`__pills(${J(box(N.trial))})`))}`);
    assert.equal(await V.p.ev(`window.__ups.length - ${n}`), 1, 'one POST /upload');
    const got = await V.p.ev(`(async () => { const p = ATTACH.get(${J(key(N.trial))})[0]; const r = await fetch('/upload/' + p.path.split('/').slice(-2).map(encodeURIComponent).join('/')); return [r.status, r.headers.get('content-type'), (await r.arrayBuffer()).byteLength === p.bytes]; })()`);
    assert.deepEqual(got, [200, 'image/png', true], 'the dashboard serves the stored image back, its bytes all there');
  });

  await sub('C2: Send carries the box\'s files with the words in its thread-say, and the pills leave the box', async () => {
    await clear();
    await V.p.ev(`__put(${J(key(N.trial))})`);
    assert.ok(await V.settle(uploaded(N.trial), 10000), 'setup: the file uploaded');
    const [f] = await V.p.ev(under(N.trial));
    await V.p.ev(`(document.querySelector(${J(box(N.trial))}).value = 'See this', true)`);
    await V.p.click(`#nr-card [data-nr-send="${N.trial}"]`);
    await V.soon(`window.__posts.some((x) => x.action === 'thread-say')`, 'the reply posted');
    const said = (await acts(V, 'thread-say')).map((b) => [b.id, b.text, b.files ?? null]);
    assert.deepEqual(said, [[N.trial, 'See this', [{ name: f.name, path: f.path, bytes: f.bytes }]]], `one thread-say, its words and its file: ${J(said)}`);
    assert.ok(await V.settle(`__pills(${J(box(N.trial))}).length === 0 && !ATTACH.get(${J(key(N.trial))})?.length`, 4000), 'the pills leave the box once the reply is on its way');
  });

  await sub('C3: files with no words are sent too, as the thread composer sends them', async () => {
    await clear();
    await V.p.ev(`__put(${J(key(N.trial))})`);
    assert.ok(await V.settle(uploaded(N.trial), 10000), 'setup: the file uploaded');
    await V.p.click(`#nr-card [data-nr-send="${N.trial}"]`);
    assert.ok(await V.settle(`window.__posts.some((x) => x.action === 'thread-say')`, 4000), 'files alone post a thread-say');
    const said = (await acts(V, 'thread-say')).map((b) => [b.id, b.text, (b.files ?? []).length]);
    assert.deepEqual(said, [[N.trial, '', 1]], `no words, one file: ${J(said)}`);
  });

  await sub('C5: Ctrl+Enter in the reply box presses its Send', async () => {
    await clear();
    await V.p.ev(`(() => { const f = document.querySelector(${J(box(N.trial))}); f.value = 'By the key'; f.focus(); return true; })()`);
    await V.p.key('Enter', 2);
    assert.ok(await V.settle(`window.__posts.some((x) => x.action === 'thread-say')`, 4000), 'Ctrl+Enter posts the reply');
    assert.deepEqual((await acts(V, 'thread-say')).map((b) => [b.id, b.text]), [[N.trial, 'By the key']], 'once, its words');
  });

  await sub('C6: on a resolved note, files are refused before anything is sent (a reopen takes words only); the pill and the words stay', async () => {
    await clear();
    await V.p.ev(`__put(${J(key(N.plans))})`);
    assert.ok(await V.settle(uploaded(N.plans), 10000), 'setup: the file uploaded');
    await V.p.ev(`(document.querySelector(${J(box(N.plans))}).value = 'Still wrong', true)`);
    // a resolved note's Send is a decision kit-145's press guard holds for a pointer that pressed too soon, which a loaded
    // box can make a real click (the proof run at 8c07d0ad); this check is the refusal, so it presses as a key does
    await V.p.ev(`(document.querySelector('#nr-card [data-nr-send="${N.plans}"]').click(), true)`);
    assert.ok(await V.settle(`${err} === 'Files go on an open note: send your words first to reopen it, then the files.'`, 4000), `the card says why: ${J(await V.p.ev(err))}`);
    assert.deepEqual(await V.p.ev(`window.__posts.filter((x) => x.action.startsWith('thread-')).map((x) => x.action)`), [], 'nothing is sent');
    assert.deepEqual([await V.p.ev(`ATTACH.get(${J(key(N.plans))})?.length ?? 0`), await V.p.ev(`document.querySelector(${J(box(N.plans))}).value`)], [1, 'Still wrong'], 'the file and the words stay');
  });

  await sub('C8: while a file is still uploading, Send waits and says so', async () => {
    await clear();
    await V.p.ev('(window.__upWait = 3000, true)');
    await V.p.ev(`__put(${J(key(N.trial))})`);
    await V.p.ev(`(document.querySelector(${J(box(N.trial))}).value = 'Too soon', true)`);
    await V.p.click(`#nr-card [data-nr-send="${N.trial}"]`);
    assert.ok(await V.settle(`${err} === 'Wait for the files to finish uploading.'`, 2000), `the card says to wait: ${J(await V.p.ev(err))}`);
    assert.deepEqual(await V.p.ev(`window.__posts.filter((x) => x.action.startsWith('thread-')).map((x) => x.action)`), [], 'nothing is sent while it uploads');
  });

  await sub('C7: a Send the server refuses puts its files back in the box with its words', async () => {
    await clear();
    await V.p.ev(`__put(${J(key(N.trial))})`);
    assert.ok(await V.settle(uploaded(N.trial), 10000), 'setup: the file uploaded');
    await V.p.ev(`(window.__replies['thread-say'] = { status: 400, body: { error: 'refused here' } }, document.querySelector(${J(box(N.trial))}).value = 'Refused words', true)`);
    await V.p.click(`#nr-card [data-nr-send="${N.trial}"]`);
    await V.soon(`window.__posts.some((x) => x.action === 'thread-say')`, 'setup: the reply posted');
    assert.equal((await acts(V, 'thread-say'))[0].files?.length ?? 0, 1, 'setup: it carried the file');
    assert.ok(await V.settle(`__pills(${J(box(N.trial))}).filter((x) => x.startsWith('ok ')).length === 1 && document.querySelector(${J(box(N.trial))}).value === 'Refused words'`, 6000), `the file and the words are back: ${J(await V.p.ev(`[__pills(${J(box(N.trial))}), document.querySelector(${J(box(N.trial))}).value]`))}`);
  });

  await sub("C9: the card's redraw keeps each reply box as it is: its field, its file chooser, its paste note and its pills (the card's HTML doesn't change with a pill)", async () => {
    await clear();
    await V.p.ev(`__put(${J(key(N.trial))})`);
    assert.ok(await V.settle(uploaded(N.trial), 10000), 'setup: the file uploaded');
    await V.p.ev(`__pasteAt(${J(box(N.trial))}, true)`);
    // the chooser open across the redraw: its file picked before, its change fired after
    await V.p.ev(`(async () => { window.__chosen = await __png('chosen.png'); return true; })()`);
    await V.p.ev(`(() => { const b = document.querySelector(${J(box(N.trial))}).closest('.cbox'); window.__was = { field: document.querySelector(${J(box(N.trial))}), input: b?.querySelector('input[data-cb-file]') ?? null }; window.__html = NR.html; if (window.__was.input) { const dt = new DataTransfer(); dt.items.add(window.__chosen); window.__was.input.files = dt.files; } nrDraw(); window.__same = NR.html === window.__html; NR.html = ''; nrDraw(); return true; })()`);
    const kept = await V.p.ev(`(() => { const f = document.querySelector(${J(box(N.trial))}), b = f?.closest('.cbox'); return { field: !!window.__was.field && f === window.__was.field, input: !!window.__was.input && b.querySelector('input[data-cb-file]') === window.__was.input, note: b?.querySelector('[data-paste-note]:not([hidden])')?.textContent ?? '', pills: __pills(${J(box(N.trial))}).filter((x) => x.startsWith('ok ')).length, same: window.__same }; })()`);
    assert.deepEqual(kept, { field: true, input: true, note: 'Only images paste here. Drop other files instead.', pills: 1, same: true }, `after a forced redraw, the same box: ${J(kept)}`);
    await V.p.ev(`(() => { const i = window.__was.input; if (i) i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    assert.ok(await V.settle(`__pills(${J(box(N.trial))}).includes('ok chosen.png')`, 10000), `the file chosen across the redraw is a pill: ${J(await V.p.ev(`__pills(${J(box(N.trial))})`))}`);
    // the note moves on (to check) under the kept box: its field takes the new state's placeholder and label (spec-2 F1)
    // the earlier subtests' sends are still pending on this note (their turns never land): the owner's move would read open
    await V.p.ev(`(window.__field = document.querySelector(${J(box(N.trial))}), TL.pend = TL.pend.filter((x) => x.thread !== ${J(N.trial)}), true)`);
    await V.rows({ ...ROWS, [N.trial]: inM(1, ROW.C12()) });
    const moved = await V.settle(`document.querySelector(${J(box(N.trial))})?.placeholder === 'Not yet? Say what is still wrong'`, 6000);
    const f = await V.p.ev(`(() => { const x = document.querySelector(${J(box(N.trial))}); return { same: x === window.__field, placeholder: x?.placeholder ?? null, label: x?.getAttribute('aria-label') ?? null }; })()`);
    assert.ok(moved && f.same, `the kept field takes the to-check placeholder: ${J(f)}`);
    assert.equal(f.label, 'Reply to note 1', 'and its label');
    await V.rows(ROWS);
    await V.settle(`document.querySelector(${J(box(N.trial))})?.placeholder === 'Reply'`, 6000);
  });

  await sub("C10: a file the dashboard refused keeps Send from sending, and the card says to remove it", async () => {
    await clear();
    await V.p.ev('(window.__upFail = true, true)');
    await V.p.ev(`__put(${J(key(N.trial))})`);
    assert.ok(await V.settle(`(ATTACH.get(${J(key(N.trial))}) || []).some((p) => p.state === 'refused')`, 10000), 'setup: the upload refused');
    await V.p.ev(`(document.querySelector(${J(box(N.trial))}).value = 'With a bad file', true)`);
    await V.p.click(`#nr-card [data-nr-send="${N.trial}"]`);
    assert.ok(await V.settle(`${err} === "Remove the files that weren't taken first."`, 2000), `the card says to remove it: ${J(await V.p.ev(err))}`);
    assert.deepEqual(await V.p.ev(`window.__posts.filter((x) => x.action.startsWith('thread-')).map((x) => x.action)`), [], 'nothing is sent');
  });

  await sub('C11: a Send sent again after a refusal keeps its id only for the same words and the same files', async () => {
    await clear();
    await V.p.ev(`__put(${J(key(N.trial))}, 'a.png')`);
    assert.ok(await V.settle(uploaded(N.trial), 10000), 'setup: file a uploaded');
    await V.p.ev(`(window.__replies['thread-say'] = { status: 400, body: { error: 'refused here' } }, document.querySelector(${J(box(N.trial))}).value = 'Again', true)`);
    const send = async (n) => { await V.p.click(`#nr-card [data-nr-send="${N.trial}"]`); await V.soon(`window.__posts.filter((x) => x.action === 'thread-say').length === ${n}`, `setup: send ${n} posted`); await V.soon(`(ATTACH.get(${J(key(N.trial))}) || []).length === 1 && document.querySelector(${J(box(N.trial))}).value === 'Again'`, `setup: send ${n}'s file and words back`); await V.p.ev(`(unflash('press:tl:' + ${J(N.trial)}), true)`); };
    await send(1);
    await send(2);
    await V.p.ev(`(() => { ATTACH.delete(${J(key(N.trial))}); drawPills(${J(key(N.trial))}); return true; })()`);
    await V.p.ev(`__put(${J(key(N.trial))}, 'b.png')`);
    assert.ok(await V.settle(uploaded(N.trial), 10000), 'setup: file b uploaded');
    await send(3);
    const ids = (await acts(V, 'thread-say')).map((b) => b.client);
    assert.deepEqual([ids[1] === ids[0], ids[2] !== ids[1]], [true, true], `the same words and file keep the id; another file takes a new one: ${J(ids)}`);
  });
});
