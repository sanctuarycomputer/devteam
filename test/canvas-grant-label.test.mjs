// A canvas pin's card names the computer a note was posted from: '<name> via <computer>', as the
// dashboard's thread does. The box's gateway marks such a post with x-devteam-grant (hub-grant@1 §11),
// and /api/threads carries the turn's via_label. A turn with none is named as before, by its person or
// 'Owner'. The label is only ever text on the page.
//
// Headless Chrome on the built canvas page, against the canvas and presence fakes, with /api/threads
// from a real dashboard that wrote the turns. Each check is its own subtest, so one failing never hides
// the next. Run: node --test test/canvas-grant-label.test.mjs (Chrome and Node 22; apps/dashboard built).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { canDrive } from './lib/chrome.mjs';
import { CANVAS, noExceptions, serve, twoPages, within } from './lib/canvas-cursors-fixture.mjs';
import { dashboardOnFreePort, threadsFixture } from './lib/kit.mjs';

const SLUG = 'grant-label';
const MARKUP = '<b id=pwned>x</b>';
const ANA = { 'x-devteam-person': 'ana;name=Ana' };
const from = (label) => ({ 'x-devteam-grant': `g-x;owner-act=0;label=${encodeURIComponent(label)}` });

test('canvas pins: a note posted from a computer names it, as text; any other note is named as before', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 280000 }, async (t) => {
  const F = threadsFixture('canvas-grant-label');
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  t.after(async () => { await dash.stop(); F.done(); });
  const post = async (name, body, headers) => {
    const r = await fetch(`http://127.0.0.1:${port}/api/${name}`, { method: 'POST', headers: { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const said = await r.text();
    assert.equal(r.status, 200, `${name} ${JSON.stringify(body)}: ${said}`);
    return JSON.parse(said).out.split('\n')[0].trim();
  };
  const subject = { kind: 'artifact', slug: SLUG, at: `chore-canvas-${SLUG}`, anchor: { node: 'n-card' } };
  const id = await post('thread-new', { title: 'On Card', text: 'named, no computer', subject }, ANA);
  const say = (text, headers) => post('thread-say', { id, text }, headers);
  await say('nobody, no computer', {});
  await say('named, a computer', { ...ANA, ...from("Alex's laptop") });
  await say('nobody, a computer', from("Alex's laptop"));
  await say('markup', { ...ANA, ...from(MARKUP) });
  F.sup(['thread', 'reply', id, 'the reply']);
  // labels the gateway refuses, in lines written by hand
  F.hand('owner', { type: 'turn', thread: id, text: 'control characters', via: 'grant:g-x', via_label: 'Al\u202eex\u0007\n  box', owner_act: false }, 0);
  F.hand('owner', { type: 'turn', thread: id, text: 'nothing to show', via: 'grant:g-x', via_label: '\u202e', owner_act: false }, -5);

  const page = (req, res) => {
    if (req.url.split('?')[0] !== '/api/threads') return serve(req, res);
    const up = http.get({ host: '127.0.0.1', port, path: req.url }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { res.writeHead(502); res.end(); });
  };
  const ctx = await twoPages(t, { canvases: { [SLUG]: CANVAS }, slug: SLUG, serve: page });
  const { A } = ctx;
  const pin = `#pins .pin[data-thread="${id}"]`;
  await within(ctx, () => A.ev(`!!document.querySelector(${JSON.stringify(pin)})`), 'the pin');
  await A.click(pin);
  // each shown turn's writer, by the turn's words
  const who = () => A.ev("Object.fromEntries([...document.querySelectorAll('#pinCard .turn')].map((e) => [e.querySelector('.text').textContent, e.querySelector('.who').textContent]))");
  await within(ctx, async () => Object.keys(await who()).length === 8, "the card's 8 turns", async () => JSON.stringify(await who()));
  const shown = await who();

  await t.test('L1 a note from a computer reads <name> via <computer>', () => {
    assert.equal(shown['named, a computer'], "Ana via Alex's laptop");
    assert.equal(shown['nobody, a computer'], "Owner via Alex's laptop");
  });
  await t.test('L2 a note with no computer, and the reply, read as before', () => {
    assert.deepEqual([shown['named, no computer'], shown['nobody, no computer'], shown['the reply']], ['Ana', 'Owner', 'The supervisor']);
  });
  await t.test('L3 a label holding markup is text', async () => {
    assert.equal(shown.markup, `Ana via ${MARKUP}`);
    assert.equal(await A.ev("document.querySelectorAll('#pinCard .who *, #pwned').length"), 0, 'no element made from a label');
  });
  await t.test('L4 a label is flattened to one line, and one with nothing to show reads a computer', () => {
    assert.equal(shown['control characters'], 'Owner via Al ex box');
    assert.equal(shown['nothing to show'], 'Owner via a computer');
  });
  noExceptions(A, 'the canvas page');
});
