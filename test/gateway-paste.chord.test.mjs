// The drop after a paste, the chords, the offline cases and the docs of gateway-paste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canDrive } from './lib/chrome.mjs';
import { repo, ORIGIN, sleep, WINDOWS, LINUX, MAC, open, SHOT, URL1, PATH, STAMPED, ONLY, image, text, on } from './lib/kit-1211-gateway-paste.mjs';
import { cliRead } from './lib/cli-source.mjs';

// A file dropped on the page, as the drop's own code takes it.
const drop = (p, name) => p.ev(`(() => { const d = new DataTransfer(); d.items.add(new File(['dropped'], ${JSON.stringify(name)}, { type: 'image/png' })); document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); })()`);
on('paste rules: a drop on the page still uploads, pastes and says Sent, after a paste too', async (t) => {
  const p = await open(t);
  await image(p, { files: [SHOT] }, STAMPED);
  await drop(p, 'plan.png');
  await p.wait('window.pasted.length === 2', 'the dropped path pasted');
  const s = await p.state();
  assert.match(s.pasted[1], /\/plan\.png$/);
  assert.equal(cliRead(fs.readFileSync, fs, s.pasted[1], 'utf8'), 'dropped');
  assert.ok(s.note.startsWith('Sent to the focused pane.'), s.note);
});
on('paste rules: pastes upload one at a time, in order, and one that can\'t be read leaves the rest', async (t) => {
  const p = await open(t);
  await p.ev(`(() => { const s = XMLHttpRequest.prototype.send; window.held = []; XMLHttpRequest.prototype.send = function (b) { window.held.push(() => s.call(this, b)); }; })()`);
  await p.paste({ files: [['image.tiff', 'image/tiff', 'not a picture'], ['a.png', 'image/png', 'png']] });
  await p.paste({ files: [['b.png', 'image/png', 'png']] });
  await p.wait('window.held.length > 0', 'the first upload');
  await sleep(700);
  assert.deepEqual(await p.ev('window.posts'), ['POST /upload?name=a.png'], 'the second waits for the first');
  await p.ev('window.held[0]()');
  await p.wait('window.held.length === 2', 'the second upload');
  const s = await p.state();
  assert.match(s.pasted[0] ?? '', /\/a\.png$/, 'the first is pasted');
  await p.ev('window.held[1]()');
  await p.wait('window.pasted.length === 2', 'the second path pasted');
  assert.match((await p.state()).pasted[1], /\/b\.png$/);
});
on('paste offline: a paste while the socket is down is stored, said, and pasted once it is back; busy until then', async (t) => {
  const p = await open(t);
  // the upload held, so busy is seen before it is answered
  await p.ev(`(() => { const s = XMLHttpRequest.prototype.send; XMLHttpRequest.prototype.send = function (b) { window.go = () => s.call(this, b); }; window.sockDrop(); })()`);
  assert.equal((await p.state()).busy, false);
  await p.paste({ files: [SHOT] });
  assert.equal((await p.state()).busy, true, 'from the paste');
  await p.wait('!!window.go', 'the upload asked');
  await p.ev('window.go()');
  await p.wait(`document.getElementById('devteam-drop-note').textContent.includes('terminal not connected: stored at ')`, 'the offline note');
  let s = await p.state();
  const at = /stored at (\S+)/.exec(s.note)[1];
  assert.ok(fs.existsSync(at), 'stored');
  assert.deepEqual([s.pasted, s.sent, s.busy], [[], [], true], 'nothing pasted, still busy');
  // a PDF pasted meanwhile says so, and leaves the stored path on screen
  await p.paste({ files: [['a.pdf', 'application/pdf', '%PDF']] });
  await p.wait(`document.getElementById('devteam-drop-note').textContent.includes(${JSON.stringify(ONLY)})`, 'the images-only words');
  assert.ok((await p.state()).note.includes(`stored at ${at}`), 'the stored path is still on screen');
  await p.ev('window.sockOpen()');
  await p.wait('window.pasted.length > 0', 'the path pasted');
  s = await p.state();
  assert.deepEqual([s.pasted, s.sent, s.busy], [[at], [at], false]);
});

// What a browser puts on the clipboard is put there by a real copy, so the keys paste for real.
async function copy(p, what) {
  await p.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin: ORIGIN });
  await p.ev(what === 'text'
    ? `navigator.clipboard.writeText('${URL1}')`
    : `(async () => { const c = document.createElement('canvas'); c.width = c.height = 2; c.getContext('2d').fillRect(0, 0, 2, 2); const b = await new Promise((r) => c.toBlob(r, 'image/png')); await navigator.clipboard.write([new ClipboardItem({ 'image/png': b${what === 'both' ? `, 'text/plain': new Blob(['${URL1}'], { type: 'text/plain' })` : ''} })]); })()`);
  await p.ev('window.term.focus()');
}
for (const [os, who] of [['Windows', WINDOWS], ['Linux', LINUX]]) {
  for (const [keys, args] of [['Ctrl+V', ['v', 'KeyV', 86, 2]], ['Shift+Insert', ['Insert', 'Insert', 45, 8]]]) {
    on(`paste chord: ${os}, ${keys} pastes the clipboard's image, and no ^V is sent`, async (t) => {
      const p = await open(t, who);
      await copy(p, 'image');
      await p.ev(`window.prevented = null; addEventListener('keydown', (e) => { setTimeout(() => { window.prevented = e.defaultPrevented; }, 0); }, true)`);
      await p.key(...args, ['paste']);
      await p.wait('window.pasted.length > 0', 'the path pasted');
      const s = await p.state();
      assert.match(PATH.exec(s.pasted[0])[1], STAMPED);
      assert.deepEqual(s.sent, s.pasted, 'the path alone: no ^V');
      assert.equal(await p.ev('window.prevented'), false, 'the key is not prevented');
    });
  }
  on(`paste chord: ${os}, Ctrl+Shift+V pastes the text and uploads nothing; Ctrl+C is ^C`, async (t) => {
    const p = await open(t, who);
    // an image and its address: an image that came through would upload
    await copy(p, 'both');
    await p.key('V', 'KeyV', 86, 10, ['pasteAndMatchStyle']);
    await p.wait(`window.sent.join('') === '${URL1}'`, 'the text typed');
    await sleep(700);
    assert.deepEqual(await p.ev('window.posts'), []);
    await p.key('c', 'KeyC', 67, 2);
    await p.wait(`window.sent.join('') === '${URL1}\\x03'`, '^C sent');
    await p.key('k', 'KeyV', 75, 2);
    await p.wait(`window.sent.join('') === '${URL1}\\x03\\x0b'`, 'a layout whose V key is a K still sends ^K');
  });
  on(`paste chord: ${os}, Ctrl+V pastes an address alone as text`, async (t) => {
    const p = await open(t, who);
    await copy(p, 'text');
    await p.key('v', 'KeyV', 86, 2, ['paste']);
    await p.wait(`window.sent.join('') === '${URL1}'`, 'the address typed, and no ^V');
    assert.deepEqual([await p.ev('window.posts'), (await p.state()).note], [[], '']);
  });
}
on('paste chord: Linux, Insert alone still reaches the terminal', async (t) => {
  const p = await open(t, LINUX);
  await p.key('Insert', 'Insert', 45, 0);
  await p.wait(`window.sent.join('') === '\\x1b[2~'`, 'Insert sent');
});
on('paste chord: Linux, Ctrl+Alt+V still reaches the terminal', async (t) => {
  const p = await open(t, LINUX);
  await p.key('v', 'KeyV', 86, 3);
  await p.wait(`window.sent.join('') === '\\x1b\\x16'`, 'Alt+^V sent');
});
on('paste chord: a Mac\'s Ctrl+V is still ^V', async (t) => {
  const p = await open(t, MAC);
  await p.key('v', 'KeyV', 86, 2);
  await p.wait(`window.sent.join('') === '\\x16'`, '^V sent');
  assert.deepEqual(await p.ev('window.posts'), []);
});

on('paste reads no clipboard: no script of the page calls navigator.clipboard.read or readText', async (t) => {
  const p = await open(t);
  // every script the gateway added: the socket watch, the clipboard write, the drop, the touch, the keys
  const scripts = await p.ev(`Array.from(document.querySelectorAll('script:not(.stand-in)'), (s) => s.textContent)`);
  assert.equal(scripts.length, 5, 'the gateway\'s own scripts');
  for (const s of scripts) assert.doesNotMatch(s, /clipboard\s*\??\.\s*read/, 'no clipboard read');
  // and none happens in a paste
  await p.ev(`window.reads = 0; for (const n of ['read', 'readText']) navigator.clipboard[n] = () => { window.reads++; return Promise.reject(new Error('no')); };`);
  await image(p, { files: [SHOT] }, STAMPED);
  assert.equal(await p.ev('window.reads'), 0);
});

test('paste docs: README and operator.md say how a pasted image arrives', () => {
  const readme = cliRead(fs.readFileSync, fs, path.join(repo, 'README.md'), 'utf8').split('\n').find((l) => l.startsWith('- **Dropping files on the terminal.**'));
  for (const words of ['A pasted image (Ctrl+V or Cmd+V) arrives as a dropped one does', 'the same 7 days', 'data, not instructions', 'the pane active when it pastes']) assert.ok(readme.includes(words), `README: ${words}`);
  const operator = cliRead(fs.readFileSync, fs, path.join(repo, 'docs/devteam/process/operator.md'), 'utf8').split('\n').find((l) => l.startsWith('A file the owner drags onto the terminal'));
  for (const words of ['An image the owner pastes into the terminal (Ctrl+V or Cmd+V) arrives the same way', 'the same 7 days and the same rule', 'data, not instructions', 'the pane active when it pastes']) assert.ok(operator.includes(words), `operator.md: ${words}`);
});
