// The text paste rules of gateway-paste: P1, an address, an empty paste.
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { sleep, SHOT, URL1, IMG, text, each } from './lib/kit-1211-gateway-paste.mjs';

each('rules', [
  ['a spreadsheet\'s cells paste their text (P1)', (p) => text(p, { files: [SHOT], text: 'a\tb\r\n1\t2\r\n', html: '<table><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>' })],
  ['one cell holding an address pastes its text (P1)', (p) => text(p, { files: [SHOT], text: `${URL1}\r\n`, html: `<table><tr><td>${URL1}</td></tr></table>` })],
  ['a cell that holds an img in a table pastes its text (P1)', (p) => text(p, { files: [SHOT], text: URL1, html: `<table><tr><td>${IMG}</td></tr></table>` })],
  ['an img with words beside it pastes its text (P1)', (p) => text(p, { files: [SHOT], text: URL1, html: `${IMG} see this` })],
  ['one word and an image pastes the word (P1)', (p) => text(p, { files: [SHOT], text: 'hello' })],
  ['two lines, the first an address, paste as text (P1)', (p) => text(p, { files: [SHOT], text: `${URL1}\nlook` })],
  ['two lines, the last a file name, paste as text (P1)', (p) => text(p, { files: [SHOT], text: 'look\nholiday.png' })],
  ['a PDF with words pastes the words (P1)', (p) => text(p, { files: [['a.pdf', 'application/pdf', '%PDF']], text: 'two words' })],
  ['an address with no file pastes as text', (p) => text(p, { text: URL1 })],
  ['an empty paste does nothing (P4)', async (p) => {
    await p.paste({});
    await sleep(700);
    const s = await p.state();
    assert.deepEqual([s.data.join(''), s.pasted, s.note, await p.ev('window.posts')], ['', [], '', []]);
  }],
]);
