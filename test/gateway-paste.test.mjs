// A pasted image on the box's Terminal page (cloud/gateway.mjs, TERM_DROP; kit-690): the gateway's real
// page, scripts and POST /upload, in headless Chrome. ttyd is not here: its page is a stand-in that loads
// the xterm.js ttyd 1.7.7 bundles (its yarn.lock: 5.4.0) and, as ttyd's does, sends what onData gives to
// its socket; the socket is a fake. So what xterm.js types and what its paste handler does are real.
// xterm.js comes from jsdelivr, checked against its sha256: the kit has no packages.
// Run: node --test --test-concurrency=1 test/gateway-paste.test.mjs (Node 22 or later, and Chrome)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { G, sleep, SHOT, PNG, URL1, IMG, STAMPED, ONLY, image, text, each } from './lib/kit-1211-gateway-paste.mjs';

each('rules', [
  ['a screenshot (P2)', (p) => image(p, { files: [SHOT] }, STAMPED, { bytes: PNG })],
  ['Chrome\'s Copy Image, a PNG and HTML of a lone img (P2)', (p) => image(p, { files: [SHOT], html: `<meta charset='utf-8'>${IMG}` }, STAMPED)],
  ['Firefox\'s Copy Image, its address as text and a meta before the img (P2)', (p) => image(p, { files: [SHOT], text: URL1, html: `<meta charset='utf-8'>${IMG}` }, STAMPED)],
  ['Firefox\'s Copy Image in the fragment wrappers Windows adds (P2)', (p) => image(p, { files: [SHOT], text: `${URL1}\r\n`, html: `<html>\r\n<body>\r\n<!--StartFragment--><meta charset='utf-8'>${IMG}<!--EndFragment-->\r\n</body>\r\n</html>` }, STAMPED)],
  ['a Finder copy of shot.jpg, the file and its name as text (P2)', (p) => image(p, { files: [['shot.jpg', 'image/jpeg', 'png']], text: 'shot.jpg' }, /^shot\.jpg$/)],
  ['a PNG with a PDF: the image goes and the note says the rest did not (P2b)', async (p) => {
    const at = await image(p, { files: [SHOT, ['a.pdf', 'application/pdf', '%PDF']] }, STAMPED, { note: ONLY });
    assert.ok((await p.state()).note.includes(at), 'and names the path');
  }],
  ['two images paste together, joined by a space (P2)', async (p) => {
    await p.paste({ files: [['a.png', 'image/png', 'png'], ['b.png', 'image/png', 'png']] });
    await p.wait('window.pasted.length > 0', 'the paths pasted');
    const s = await p.state();
    assert.match(s.pasted[0], /^\S+\/a\.png \S+\/b\.png$/, 'in order, no trailing space');
    assert.deepEqual(s.data, s.pasted);
  }],
  ['a PDF alone pastes nothing and says why (P3)', async (p) => {
    assert.equal(await p.paste({ files: [['a.pdf', 'application/pdf', '%PDF']] }), true);
    await sleep(700);
    const s = await p.state();
    assert.equal(s.note, ONLY);
    assert.equal(s.shown, 'block');
    assert.deepEqual([s.data, s.sent, s.pasted, await p.ev('window.posts')], [[], [], [], []]);
  }],
  ['a Finder copy of a PDF, the file and its name as text, pastes nothing and says why (P3)', async (p) => {
    assert.equal(await p.paste({ files: [['a.pdf', 'application/pdf', '%PDF']], text: 'a.pdf' }), true);
    await p.wait(`document.getElementById('devteam-drop-note').textContent === ${JSON.stringify(ONLY)}`, 'the note');
    const s = await p.state();
    assert.deepEqual([s.data, s.pasted, await p.ev('window.posts')], [[], [], []]);
  }],
  ['each text that only names its files, and each that only looks like one (P2, P1)', async (p) => {
    for (const named of ['http://x.test/a', 'https://x.test/a', 'HTTPS://x.test/a', 'file:///a', 'data:image/png;base64,AA', 'image.png\r\n', ...['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic', 'tif', 'tiff', 'bmp'].map((e) => `holiday.${e}`)]) assert.equal(await p.paste({ files: [SHOT], text: named }), true, `names its image: ${named}`);
    // every one that is taken for a name, so one run shows them all
    const taken = [];
    for (const words of ['see https://x.test/a', 'holiday.png is nice', 'holiday.pdf', 'ftp://x.test/a', 'holiday.tiffany',
      'https://x.test/a is down, please look', 'http: server closed the connection', 'https: see below', 'file: not found', 'data: 3 rows failed to load', 'https:',
      'https://x.test/a\tb', 'https://x.test/a b', 'https://x.test/a\u000bb', 'https://x.test/a b', 'https://x.test/a\fb', 'look holiday.png', 'look\u000bholiday.png', 'https://x.test/a\u0085holiday.png', 'look\rholiday.png', 'look\fholiday.png', 'look\u2029holiday.png', 'https://x.test/a\u00a0look', 'https://x.test/a\u2003look']) if (await p.paste({ files: [SHOT], text: words })) taken.push(words);
    assert.deepEqual(taken, [], 'taken for a name, and their words lost');
    assert.equal(await p.paste({ files: [SHOT], text: 'https://x.test/a is down, look', html: IMG }), false, 'words after an address, beside HTML of a lone img');
  }],
]);

test('paste rules: a drop\'s note still says Sent, a paste\'s Pasted', () => {
  assert.ok(G.dropNote(['/d/a.png']).startsWith('Sent to the focused pane. '));
  assert.ok(G.dropNote(['/d/a.png'], 'Pasted').startsWith('Pasted to the focused pane. '));
});
