// The D1 name rules and the stored names of gateway-paste.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canDrive } from './lib/chrome.mjs';
import { sleep, SHOT, LOGO, IMG, PATH, STAMPED, READ, image, text, each } from './lib/kit-1211-gateway-paste.mjs';
import { cliRead } from './lib/cli-source.mjs';

each('rules', [
  // kit-691's D1, the text box's rule: a name is the whole line, a path ending in it, or one word ending in an extension
  ...[[LOGO, 'see the logo'], [LOGO, 'thelogo'], [SHOT, 'look at chart.png'], [SHOT, 'look holiday.png'],
    [SHOT, `look${String.fromCharCode(0xa0)}holiday.png`, 'look holiday.png with a no-break space']].map(([file, words, what = words]) =>
    [`'${what}' beside ${file === LOGO ? 'an image named logo' : 'a screenshot'} pastes as text (D1)`, (p) => text(p, { files: [file], text: words })]),
  ['an image and HTML of a table, with no text, is left to the browser, as in the text box (D1 order)', async (p) => {
    assert.equal(await p.paste({ files: [SHOT], html: `<table><tr><td>${IMG}</td></tr></table>` }), false, 'not taken');
    await sleep(700);
    const s = await p.state();
    // xterm.js takes the paste and types its empty text
    assert.deepEqual([s.data.join(''), s.pasted, s.note, await p.ev('window.posts')], ['', [], '', []], 'nothing typed, uploaded or said');
  }],
  ['an image\'s whole name, a path ending in it, or one word with an extension names it (D1)', async (p) => {
    const taken = [];
    for (const spec of [{ files: [LOGO], text: 'logo' }, { files: [LOGO], text: '/Users/me/logo' }, { files: [LOGO], text: 'C:\\Users\\me\\logo\r\n' }, { files: [SHOT], text: 'IMG_0001.JPG' }]) if (await p.paste(spec)) taken.push(spec.text);
    assert.deepEqual(taken, ['logo', '/Users/me/logo', 'C:\\Users\\me\\logo\r\n', 'IMG_0001.JPG'], 'each names its image');
  }],
]);

each('names', [
  ['a clipboard image is pasted-<date>-<time> in local time', async (p) => {
    await p.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Kathmandu' }); // never UTC
    const at = await image(p, { files: [SHOT] }, STAMPED);
    const now = await p.ev(`(() => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]; })()`);
    const m = /pasted-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)\.png$/.exec(at).slice(1).map(Number);
    const ms = (a) => Date.UTC(a[0], a[1] - 1, a[2], a[3], a[4], a[5]);
    assert.ok(ms(now) - ms(m) >= 0 && ms(now) - ms(m) < 30000, `${m} is the moment of the paste (${now})`);
  }],
  ['a copied file keeps its name', (p) => image(p, { files: [['shot.jpg', 'image/jpeg', 'png']] }, /^shot\.jpg$/)],
  ['a clipboard GIF goes as it is, byte for byte', (p) => image(p, { files: [['image.gif', 'image/gif', 'GIF89a, two frames']] }, /^pasted-\d{8}-\d{6}\.gif$/, { bytes: Buffer.from('GIF89a, two frames') })],
  ['a clipboard WebP goes as it is, byte for byte', (p) => image(p, { files: [['image.webp', 'image/webp', 'RIFF, a webp']] }, /^pasted-\d{8}-\d{6}\.webp$/, { bytes: Buffer.from('RIFF, a webp') })],
  ['a clipboard image with no name is stamped', (p) => image(p, { files: [['', 'image/png', 'png']] }, STAMPED)],
  ['a clipboard JPEG is named .jpg', (p) => image(p, { files: [['image.jpg', 'image/jpeg', 'png']] }, /^pasted-\d{8}-\d{6}\.jpg$/)],
  ['a JPEG named shot.jfif keeps its name, and arrives as a path with the drop\'s space', async (p) => {
    await p.paste({ files: [['shot.jfif', 'image/jpeg', 'png']] });
    await p.wait('window.sent.length === 2', 'the path and its space');
    const s = await p.state();
    assert.equal(PATH.exec(s.pasted[0])[1], 'shot.jfif');
    assert.deepEqual(s.sent, [s.pasted[0], ' ']);
    assert.ok(fs.statSync(s.pasted[0]).size > 0, 'stored');
  }],
  ['a BMP is redrawn as PNG, under its own name', async (p) => {
    const at = await image(p, { files: [['scan.bmp', 'image/bmp', 'bmp']] }, /^scan\.png$/);
    const png = cliRead(fs.readFileSync, fs, at);
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG bytes');
    const pixels = await p.ev(`(async () => { const b = await createImageBitmap(new Blob([Uint8Array.from(atob('${png.toString('base64')}'), (c) => c.charCodeAt(0))])); const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const x = c.getContext('2d'); x.drawImage(b, 0, 0); return [b.width, b.height, ...x.getImageData(0, 0, b.width, b.height).data]; })()`);
    assert.deepEqual(pixels, [2, 1, 255, 0, 0, 255, 0, 0, 255, 255], 'the same picture');
  }],
  ['a clipboard BMP is redrawn and stamped', (p) => image(p, { files: [['image.bmp', 'image/bmp', 'bmp']] }, STAMPED)],
  ['an image the browser can\'t decode uploads nothing and says so', async (p) => {
    await p.paste({ files: [['image.tiff', 'image/tiff', 'not a picture']] });
    await p.wait(`document.getElementById('devteam-drop-note').textContent === ${JSON.stringify(READ)}`, 'the note');
    const s = await p.state();
    assert.deepEqual([s.data, s.pasted, await p.ev('window.posts'), s.busy], [[], [], [], false]);
  }],
]);
