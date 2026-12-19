import { test as nodeTest } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { AT_REST, FRAMES, IS_OPEN, ON_PAGE, PEEK_ON, SEEN, STEADY, TAB, open, paneMenu, showCard, soonIn } from './lib/dashboard-inbox-panel-fixture.mjs';

// kit-1003: threads-core runs as apps/dashboard/lib-dist/ modules, the port of the dashboard page's threads-core block;
// with no lib-dist/, every test skips locally; under CI the file fails
const LIB = new URL('../apps/dashboard/lib-dist/', import.meta.url);
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';

test('the Inbox in the panel (part 7 of 9: every control: q1 to q3)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, soon, again, size, reload, fx, chrome, later, port } = await open(t, '#overview');
  const { Q } = fx;
  const len = () => p.ev('history.length');
  const back = () => p.ev('history.back(); void 0');
  const ON_INBOX = `${AT_REST} && ${TAB('inbox')}?.getAttribute('aria-selected') === 'true' && ${SEEN('#th-inbox')}`;

  // AC5 (done-when 5), last: it answers questions and changes the counts. Each control on its own fixture question,
  // pressed in the panel's Inbox tab; each post's body read by a wrap of the page's fetch (chrome.mjs drops CDP events).
  await t.test('every control from the panel', async () => {
    const { q1, q2, q3, q4, q5, q6 } = fx.q;
    const IN = (sel) => `#th-inbox ${sel}`;
    const PIN = (id) => `document.querySelector('#tl-pins [data-tl-pin="${id}"]')`;
    // a press on what a selector finds once it is shown, enabled, in view and still (a click takes its centre once)
    const press = async (sel, what) => {
      await soon(`${SEEN(sel)} && !document.querySelector(${JSON.stringify(sel)}).disabled`, what);
      await p.ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' }); void 0`);
      await soon(STEADY(sel), `${what}, at rest`);
      await p.click(sel);
    };
    const focusIn = async (sel, what) => {
      await press(sel, what);
      await soon(`document.activeElement === document.querySelector(${JSON.stringify(sel)})`, `${what}, focused`);
    };
    // the body posted to url for a question (or lesson) id
    const posted = (url, id) => soon(`window.__posts.find((x) => x.url === ${JSON.stringify(url)} && x.body?.id === ${JSON.stringify(id)})?.body`, `${url} posted for ${id}`);
    // timed out, it says what the card's error line says
    // kit-734: an answer's card leaves at the press, so its going no longer says a read without it was drawn: the data's too
    const gone = (id) => soon(`!document.querySelector(${JSON.stringify(IN(`[data-qcard="${id}"]`))}) && !RAW.questions.some((q) => q.id === '${id}')`, `${id}'s card left the Inbox, and the data`)
      .catch(async (e) => assert.fail(`${e.message}; its error line: ${JSON.stringify(await p.ev(`document.getElementById('e-${id}')?.textContent ?? null`))}; its posts: ${JSON.stringify(await p.ev(`window.__posts.filter((x) => x.body?.id === '${id}').map((x) => [x.url, x.status, x.out])`))}`));
    await p.send('Page.bringToFront');
    // at 1440 (a peek opens beside the panel), whatever size an earlier subtest left
    await size(1440, 900);
    await soon('innerWidth === 1440', 'at 1440');
    await p.ev("location.hash = '#overview?th=inbox'");
    await soon(`location.hash === '#overview?th=inbox' && ${ON_INBOX} && !!document.getElementById('q-${q1}')`, 'Overview, the panel on Inbox');
    // kit-713: a card is hidden until its row is pressed: each control's card is opened from its row first (showCard)
    const show = (key, el) => showCard(p, soon, key, el);
    // (while window.__stale is set, a GET of /api/data is answered with the last one read before it was set: a read begun
    // before an answer, landing after it; window.__staleN counts them, window.__reading the real reads under way)
    await p.ev(`(() => { window.__posts = []; window.__stale = false; window.__staleN = 0; window.__reading = 0; let last = null;
      const f = window.fetch; window.fetch = (u, o) => { const url = String(u && u.url ? u.url : u).split('?')[0];
      if (url === '/api/data' && String(o?.method || 'GET').toUpperCase() === 'GET') {
        if (window.__stale && last) { window.__staleN++; return Promise.resolve(new Response(last.text, { status: 200, headers: last.headers })); }
        window.__reading++;
        return f(u, o).then(async (r) => { const text = r.ok ? await r.clone().text() : null; if (text !== null && !window.__stale) last = { text, headers: [...r.headers] }; window.__read = true; return r; })
          .finally(() => setTimeout(() => { window.__reading--; }, 300));
      }
      if (String(o?.method || 'GET').toUpperCase() !== 'POST' || !url.startsWith('/api/')) return f(u, o);
      const x = { url, body: JSON.parse(o.body || 'null') }; window.__posts.push(x);
      return f(u, o).then(async (r) => { x.status = r.status; x.out = await r.clone().text(); return r; }); }; })()`);

    // q1: a choice, the standing-rule box, Answer: the rule rides on the answer, the card leaves
    await show(`q:${q1}`, `q-${q1}`);
    await press(IN(`[data-qcard="${q1}"] input[data-pick][value="Stripe"]`), "q1's Stripe");
    await press(IN(`input[data-rulebox="${q1}"]`), "q1's rule box");
    await soon(`document.querySelector(${JSON.stringify(IN(`input[data-rulebox="${q1}"]`))}).checked`, 'the rule box checked');
    // the counts leave out a question answered on this page (inboxCount's ANSWERED, spec §2.2), even where the data read
    // after the answer still has it open: the answer's read is the one from before it
    await soon('window.__read === true', 'a read of the data through the wrap');
    await p.ev('window.__stale = true; void 0');
    // (no real read under way, none landed in the last 300 ms: none can land after the answer and drop it from ANSWERED)
    await soon('window.__reading === 0', 'no read of the data under way');
    await press(IN(`[data-answer="${q1}"]`), "q1's Answer");
    const b1 = await posted('/api/answer', q1);
    // the pick goes as its own field, the note (none here) as the words (kit-313)
    assert.deepEqual([b1.answer, b1.choice], ['', 'Stripe']);
    assert.equal(b1.rule, 'Stripe: the standing answer to questions like “Which processor?”', 'the rule box rides on the answer');
    // kit-712 (R2): the tab's count is q (the open questions and the prompt), the button's and the title's inboxCount
    // (q plus the two lessons): 7 and 9, where all three read 9 when the tab took inboxCount
    const COUNTS = `[${TAB('inbox')}.querySelector('.n.qt-q')?.textContent, document.querySelector('.pagebar .tt .n.q')?.textContent, document.title.match(/^\\((\\d+)\\)/)?.[1]]`;
    await soon(`window.__staleN > 0 && RAW.questions.some((q) => q.id === '${q1}') && !document.querySelector(${JSON.stringify(IN(`[data-qcard="${q1}"]`))})`, "a read with q1 still open, drawn")
      .catch(async (e) => assert.fail(`${e.message}: ${JSON.stringify(await p.ev(`[window.__staleN, ${COUNTS}]`))}`));
    await p.ev(FRAMES);
    // q1 gone, the terminal's prompt still up: q 7 (five questions, the review and the prompt), .tt and the title 9
    // kit-734: q1's card leaves at the press, so its going no longer says a read was drawn: the counts are waited for
    await soon(`RAW.questions.some((q) => q.id === '${q1}') && JSON.stringify(${COUNTS}) === '["7","9","9"]'`, 'the tab says q, 7; .tt and the title say 9, with q1 still open in the data')
      .catch(async (e) => assert.fail(`${e.message}: ${JSON.stringify(await p.ev(COUNTS))}`));
    await p.ev('window.__stale = false; void 0');
    await gone(q1);
    // one redraw after the data says q1 is answered: Q's subject is no longer in the Inbox, so no pin of Q's in the panel
    await soon(`!RAW.questions.some((q) => q.id === '${q1}')`, 'the data without q1');
    await p.ev("document.getElementById('questions').firstElementChild.__old = 1; void 0");
    await soon("!document.getElementById('questions').firstElementChild?.__old", 'a redraw');
    await p.ev(FRAMES);
    assert.equal(await p.ev(`tlInboxHome(TL.threads.find((x) => x.id === '${Q}'))`), false, 'Q is no longer Inbox-home');
    assert.equal(await p.ev(`(() => { const b = ${PIN(Q)}; if (!b || b.hidden || !b.getClientRects().length) return false; const r = b.getBoundingClientRect(), k = document.getElementById('th-inbox').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return x >= k.left && x <= k.right && y >= k.top && y <= k.bottom; })()`), false, "no pin of Q's inside #th-inbox");

    // q2: words typed into the note box survive a held redraw and a threads poll, focus and caret kept
    const TA = IN(`textarea[data-q="${q2}"]`);
    await show(`q:${q2}`, `q-${q2}`);
    await focusIn(TA, "q2's note");
    await p.type('half a thought');
    await soon(`document.querySelector(${JSON.stringify(TA)}).value === 'half a thought'`, 'the words typed');
    await p.ev(`(() => { const t = document.querySelector(${JSON.stringify(TA)}); t.__mine = 1; t.setSelectionRange(4, 4); })()`);
    await soonIn(p, 15000)('HELD !== null', 'a redraw arrived and held');
    // a threads poll, run here: while a draw is held the page reads the threads only with a card open (its 2 s poll),
    // so the read a landed draw would start is started by hand
    const seq = await p.ev('TL.have');
    await p.ev('tlRefresh(); void 0');
    await soon(`TL.have > ${seq}`, 'a threads poll landed');
    await p.ev(FRAMES);
    assert.deepEqual(await p.ev('(() => { const a = document.activeElement; return [a?.__mine === 1, a?.value, a?.selectionStart]; })()'), [true, 'half a thought', 4], 'the same field focused, its words and caret kept');
    // Escape there is the field's: the panel stays open, on Inbox, the head as it was (kit-715: q2's view open from its row,
    // its i in the head; q1, answered while its view was open, left its peek p=q/<q1> there, Call 7)
    const Q2_HEAD = await p.ev('location.hash');
    assert.match(Q2_HEAD, new RegExp(`^#overview\\?th=inbox&i=${q2}(&|$)`), "q2's view in the head");
    await p.key('Escape');
    await p.ev(FRAMES);
    assert.deepEqual(await p.ev(`[${ON_INBOX}, location.hash]`), [true, Q2_HEAD], 'Escape in the note box leaves the panel open');
    assert.equal(await p.ev('document.activeElement?.__mine === 1'), true, 'the focus still in the note box');
    // pin mode on, the focus still in the note box: Escape leaves pin mode, and nothing else
    await p.ev('tlPinMode(true); void 0');
    assert.equal(await p.ev('TL.pin'), true, 'pin mode on');
    await p.key('Escape');
    await p.ev(FRAMES);
    assert.deepEqual(await p.ev(`[TL.pin, ${ON_INBOX}, location.hash, document.activeElement?.__mine === 1, document.activeElement?.value]`), [false, true, Q2_HEAD, true, 'half a thought'], 'Escape leaves pin mode; the panel open, the focus and words kept');
    // blurred: the held draw lands, and the redrawn box keeps the words
    await p.ev('document.activeElement.blur(); void 0');
    await soon('HELD === null', 'the held draw landed');
    await soon(`(() => { const t = document.querySelector(${JSON.stringify(TA)}); return !!t && !t.__mine && t.value === 'half a thought'; })()`, 'the redrawn note box holds the words');
    // a peek open beside the panel (the lesson's evidence link), the focus in the note box: Escape is the field's, the peek
    // stays (spec §2.7)
    await show(`lesson:${fx.L1}`, `k-${fx.L1}`);
    await press(IN(`#k-${fx.L1} a[href^="#observation/"]`), "the lesson's evidence link");
    await soon(`${PEEK_ON('overview', 'observation/')} && peekIsOpen() && getComputedStyle(document.getElementById('drawer')).transform === 'none'`, 'the peek open beside the panel');
    const overHash = await p.ev('location.hash');
    await show(`q:${q2}`, `q-${q2}`);
    await focusIn(TA, "q2's note, the peek open");
    // (kit-268: q2's view, its i, joins the page's head under the peek, by replaceState; p kept, last)
    const peekHash = await p.ev('location.hash');
    assert.equal(peekHash, await p.ev(`headFor((() => { const h = parseHead(${JSON.stringify(overHash)}, SHELL_ROUTES); return { page: h.page, state: { ...h.state, i: ${JSON.stringify(q2)} } }; })())`), "q2's view under the peek");
    await p.key('Escape');
    await p.ev(FRAMES);
    await p.ev('new Promise((r) => setTimeout(() => r(true), 300))');
    assert.deepEqual(await p.ev(`[location.hash, peekIsOpen(), ${ON_INBOX}, document.activeElement === document.querySelector(${JSON.stringify(TA)}), document.activeElement?.value]`), [peekHash, true, true, true, 'half a thought'], 'Escape in the note box: the peek and the panel stay, the focus and words kept');
    await press('#drawer-close', "the peek's ×");
    // (kit-715: q2's view, open from its row, keeps its i in the head.) The head exactly: Overview, th=inbox and the view's i,
    // and nothing else but the peek of the last question answered with its view open (p=q/<left>, Call 7), if it is still there
    const VIEW_HEAD = (i, left) => `(() => { const [a, q = ''] = location.hash.split('?'), u = new URLSearchParams(q), keys = [...u.keys()].sort().join();
      return a === '#overview' && u.get('th') === 'inbox' && u.get('i') === '${i}' && (keys === 'i,th' || (keys === 'i,p,th' && u.get('p') === 'q/${left}')); })()`;
    await soon(`${VIEW_HEAD(q2, q1)} && document.getElementById('drawer').hidden`, 'the peek closed');
    await soon(`${ON_INBOX} && document.querySelector(${JSON.stringify(TA)})?.value === 'half a thought'`, 'the panel on Inbox, the words kept');
    // the note, sent (q2's Answer with no choice: the words as the answer)
    await press(IN(`[data-answer="${q2}"]`), "q2's Answer");
    assert.equal((await posted('/api/answer', q2)).answer, 'half a thought', 'the note sent');
    await gone(q2);

    // q3, the owner-action: Done
    await show(`q:${q3}`, `q-${q3}`);
    await press(IN(`[data-qcard="${q3}"] input[data-pick][value="Done"]`), "q3's Done");
    await press(IN(`[data-answer="${q3}"]`), "q3's Send");
    // the owner-action's label goes as the pick, the note apart (kit-1694)
    { const b = await posted('/api/answer', q3); assert.deepEqual([b.choice, b.answer], ['Done', '']); }
    await gone(q3);

  });
});

test('the Inbox in the panel (part 9 of 9: every control: the terminal\'s card, the sessions and the review)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, soon, again, size, reload, fx, chrome, later, port } = await open(t, '#overview');
  // (kit-1214: the review's answer, read by Node now, long before the review step; the page's request for it is
  // answered with this copy, so no wait in the page is on the server's review show)
  const rvAnswer = fetch(`http://127.0.0.1:${port}/api/review?id=${encodeURIComponent(fx.r)}`)
    .then(async (r) => ({ status: r.status, body: await r.text() }), (e) => ({ status: 0, body: String(e) }));
  const { Q } = fx;
  const len = () => p.ev('history.length');
  const back = () => p.ev('history.back(); void 0');
  const ON_INBOX = `${AT_REST} && ${TAB('inbox')}?.getAttribute('aria-selected') === 'true' && ${SEEN('#th-inbox')}`;

  // AC5 (done-when 5), last: it answers questions and changes the counts. Each control on its own fixture question,
  // pressed in the panel's Inbox tab; each post's body read by a wrap of the page's fetch (chrome.mjs drops CDP events).
  await t.test('every control from the panel', async () => {
    const { q1, q2, q3, q4, q5, q6 } = fx.q;
    const IN = (sel) => `#th-inbox ${sel}`;
    const PIN = (id) => `document.querySelector('#tl-pins [data-tl-pin="${id}"]')`;
    // a press on what a selector finds once it is shown, enabled, in view and still (a click takes its centre once)
    const press = async (sel, what) => {
      await soon(`${SEEN(sel)} && !document.querySelector(${JSON.stringify(sel)}).disabled`, what);
      await p.ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' }); void 0`);
      await soon(STEADY(sel), `${what}, at rest`);
      await p.click(sel);
    };
    const focusIn = async (sel, what) => {
      await press(sel, what);
      await soon(`document.activeElement === document.querySelector(${JSON.stringify(sel)})`, `${what}, focused`);
    };
    // the body posted to url for a question (or lesson) id
    const posted = (url, id) => soon(`window.__posts.find((x) => x.url === ${JSON.stringify(url)} && x.body?.id === ${JSON.stringify(id)})?.body`, `${url} posted for ${id}`);
    // timed out, it says what the card's error line says
    // kit-734: an answer's card leaves at the press, so its going no longer says a read without it was drawn: the data's too
    const gone = (id) => soon(`!document.querySelector(${JSON.stringify(IN(`[data-qcard="${id}"]`))}) && !RAW.questions.some((q) => q.id === '${id}')`, `${id}'s card left the Inbox, and the data`)
      .catch(async (e) => assert.fail(`${e.message}; its error line: ${JSON.stringify(await p.ev(`document.getElementById('e-${id}')?.textContent ?? null`))}; its posts: ${JSON.stringify(await p.ev(`window.__posts.filter((x) => x.body?.id === '${id}').map((x) => [x.url, x.status, x.out])`))}`));
    await p.send('Page.bringToFront');
    // at 1440 (a peek opens beside the panel), whatever size an earlier subtest left
    await size(1440, 900);
    await soon('innerWidth === 1440', 'at 1440');
    await p.ev("location.hash = '#overview?th=inbox'");
    await soon(`location.hash === '#overview?th=inbox' && ${ON_INBOX} && !!document.getElementById('q-${q1}')`, 'Overview, the panel on Inbox');
    // kit-713: a card is hidden until its row is pressed: each control's card is opened from its row first (showCard)
    const show = (key, el) => showCard(p, soon, key, el);
    // (while window.__stale is set, a GET of /api/data is answered with the last one read before it was set: a read begun
    // before an answer, landing after it; window.__staleN counts them, window.__reading the real reads under way)
    await p.ev(`(() => { window.__posts = []; window.__stale = false; window.__staleN = 0; window.__reading = 0; let last = null;
      const f = window.fetch; window.fetch = (u, o) => { const url = String(u && u.url ? u.url : u).split('?')[0];
      if (url === '/api/data' && String(o?.method || 'GET').toUpperCase() === 'GET') {
        if (window.__stale && last) { window.__staleN++; return Promise.resolve(new Response(last.text, { status: 200, headers: last.headers })); }
        window.__reading++;
        return f(u, o).then(async (r) => { const text = r.ok ? await r.clone().text() : null; if (text !== null && !window.__stale) last = { text, headers: [...r.headers] }; window.__read = true; return r; })
          .finally(() => setTimeout(() => { window.__reading--; }, 300));
      }
      if (String(o?.method || 'GET').toUpperCase() !== 'POST' || !url.startsWith('/api/')) return f(u, o);
      const x = { url, body: JSON.parse(o.body || 'null') }; window.__posts.push(x);
      return f(u, o).then(async (r) => { x.status = r.status; x.out = await r.clone().text(); return r; }); }; })()`);

    // (kit-715: q2's view, open from its row, keeps its i in the head.) The head exactly: Overview, th=inbox and the view's i,
    // and nothing else but the peek of the last question answered with its view open (p=q/<left>, Call 7), if it is still there
    const VIEW_HEAD = (i, left) => `(() => { const [a, q = ''] = location.hash.split('?'), u = new URLSearchParams(q), keys = [...u.keys()].sort().join();
      return a === '#overview' && u.get('th') === 'inbox' && u.get('i') === '${i}' && (keys === 'i,th' || (keys === 'i,p,th' && u.get('p') === 'q/${left}')); })()`;
    // the terminal's card: option 1 sends its number
    const menu = paneMenu();
    await p.ev("window.__paneReply = { status: 200, body: { ok: true, out: 'answered: 1. Yes' } }; void 0");
    await press(IN(`#ask-inbox [data-ask="${menu.digest}"] [data-ask-option="1"]`), "the terminal card's option 1");
    await soon('window.__paneAnswers.length === 1', 'the option posted');
    assert.deepEqual(await p.ev('window.__paneAnswers[0]'), { digest: menu.digest, option: 1, token: menu.token });
    await soon(`/Sent to the supervisor's terminal.*1\\. Yes/.test(document.getElementById('toasts')?.textContent ?? '')`, 'the option said sent');

    // Esc (spec §2.9): shown only where the hint says Esc cancels; its click posts exactly { digest, escape: true, token }
    const esc = paneMenu({ hint: 'Esc to cancel', digest: 'c3'.repeat(20) });
    await p.ev(`window.__pane = ${JSON.stringify(esc)}; window.__paneReply = { status: 200, body: { ok: true, out: 'answered: Escape' } }; void 0`);
    await soon(`!!document.querySelector('#ask-inbox [data-ask="${esc.digest}"] [data-ask-esc]')`, 'the Esc button');
    assert.equal(await p.ev(`document.querySelector('#ask-inbox [data-ask="${esc.digest}"] [data-ask-esc]').textContent`), 'Esc');
    assert.match(await p.ev(`document.querySelector('#ask-inbox [data-ask="${esc.digest}"]').textContent`), /Your click sends that option's number, or Esc, to the terminal and nothing else\./);
    await press(IN(`#ask-inbox [data-ask="${esc.digest}"] [data-ask-esc]`), 'Esc');
    await soon('window.__paneAnswers.length === 2', 'Esc posted');
    assert.deepEqual(await p.ev('window.__paneAnswers[1]'), { digest: esc.digest, escape: true, token: esc.token }, 'exactly { digest, escape: true, token }');
    await soon(`/Sent to the supervisor's terminal.*Esc/.test(document.getElementById('toasts')?.textContent ?? '')`, 'Esc said sent');
    for (const [i, hint] of ['Enter to confirm · Esc to exit', 'Esc to cancel · Esc to quit', 'Enter to confirm'].entries()) {
      const m = paneMenu({ hint, digest: `d${i}`.repeat(20) });
      await p.ev(`window.__pane = ${JSON.stringify(m)}; void 0`);
      await soon(`!!document.querySelector('#ask-inbox [data-ask="${m.digest}"] [data-ask-option="1"]:not([disabled])')`, `the card for "${hint}", armed`);
      assert.equal(await p.ev(`!!document.querySelector('#ask-inbox [data-ask-esc]')`), false, `no Esc button for "${hint}"`);
      assert.doesNotMatch(await p.ev(`document.querySelector('#ask-inbox [data-ask="${m.digest}"]').textContent`), /or Esc/, `the copy as today for "${hint}"`);
    }
    await p.ev('window.__pane = null; void 0');
    // the terminal's card goes before the next press, or the cards below it move up under the pointer
    await soon("!document.querySelector('#ask-inbox [data-ask]')", "the terminal's card gone");

    // a worker's or planner's session at a permission prompt (/api/threads' supervisor.prompts): a card with no
    // buttons, its pane text as text, and one more red question in the count and the tab title
    const n0 = await p.ev('inboxCount()');
    await p.ev(`window.__prompts = ${JSON.stringify([{ window: 'plan-<b>x</b>', line: '<img src=x onerror="window.__pwned2=1"><a href="javascript:1">Do you want to proceed?</a>' }])}; void 0`);
    await soon("!!document.querySelector('#ask-inbox [data-ask-sessions]')", "the sessions' card");
    const sc = await p.ev(`(() => { const c = document.querySelector('#ask-inbox [data-ask-sessions]'); return { text: c.innerText, tags: c.querySelectorAll('img, a, button').length, pwned: window.__pwned2 === 1, n: inboxCount(), title: document.title }; })()`);
    assert.match(sc.text, /A session is stopped at a permission prompt/);
    assert.match(sc.text, /plan-<b>x<\/b>: <img src=x/);
    assert.deepEqual([sc.tags, sc.pwned], [0, false], 'no markup, link or button from the pane');
    assert.equal(sc.n, n0 + 1);
    assert.match(sc.title, new RegExp(`^\\(${n0 + 1}\\) `));
    await p.ev('window.__prompts = null; void 0');
    await soon(`!document.querySelector('#ask-inbox [data-ask-sessions]') && inboxCount() === ${n0}`, "the sessions' card gone, the count back");

    // the review: opened full size over the panel; closed, back to the page with the panel on Inbox
    // (kit-1214: its /api/review is held from before it opens, so it is closed while it loads, by the Close its loading
    // head carries; the held request, answered after the close with Node's copy, opens nothing and throws nothing from
    // openReview; opened again and answered at once, its loaded head carries the Close too)
    await p.ev(`(() => { window.__rvHeld = new Promise((r) => { window.__rvGo = r; }); window.__rvLate = false; window.__rvErr = [];
      addEventListener('unhandledrejection', (e) => { const x = e.reason; if (/openReview|renderReviewHead/.test(String(x && x.stack))) window.__rvErr.push(String(x && x.message || x)); });
      const f = window.fetch; window.fetch = (u, o) => { const url = String(u && u.url ? u.url : u);
      if (!url.startsWith('/api/review?')) return f(u, o);
      return window.__rvHeld.then((a) => { setTimeout(() => { window.__rvLate = true; }, 0); return new Response(a.body, { status: a.status, headers: { 'content-type': 'application/json' } }); }); }; })()`);
    // a wait on named parts, all at once as one condition; timed out, it names the parts still false
    const soonAll = (parts, what) => soon(Object.values(parts).map((c) => `(${c})`).join(' && '), what).catch(async (e) => {
      const off = [];
      for (const [k, c] of Object.entries(parts)) if (!(await p.ev(`!!(${c})`).catch(() => false))) off.push(k);
      assert.fail(`${e.message}; false at the timeout: ${off.join(', ') || 'none'}`);
    });
    const RV_X = '#review-view [data-rv-close]';
    const LOADING = "/Loading the review/.test(document.getElementById('rv-head').textContent)";
    await show(`q:${fx.r}`, `q-${fx.r}`);
    await press(IN(`[data-open-review="${fx.r}"]`), 'Open the review');
    await soon(`location.hash === '#review/${fx.r}' && !document.getElementById('review-view').hidden && ${IS_OPEN} && ${ON_INBOX}`, 'the review open, the panel still open on Inbox under it');
    const w = await p.ev("[document.getElementById('review-view').getBoundingClientRect().width, document.getElementById('threads').getBoundingClientRect().width]");
    assert.ok(w[0] > w[1], `#review-view wider than the panel: ${JSON.stringify(w)}`);
    await soonAll({ close: `!!document.querySelector('${RV_X}')`, loading: LOADING }, "the review's close, while it loads");
    await soon(STEADY('#review-view [data-rv-close]'), "the review's close at rest");
    assert.equal(await p.ev("(() => { const r = document.querySelector('#review-view [data-rv-close]').getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#review-view'); })()"), true, 'the review is above the panel');
    await p.click('#review-view [data-rv-close]');
    // (kit-715: back to the review question's view, its i in the head)
    // (q6, answered last with its view open, its peek left)
    // (kit-1214: kit-1130 met a timeout here twice, with q6's peek in the head; it was not reproduced, and the wait names
    // the part that held it if it comes back)
    const CLOSED = { head: VIEW_HEAD(fx.r, q6), page: ON_PAGE('overview'), rest: AT_REST, tab: `${TAB('inbox')}?.getAttribute('aria-selected') === 'true'`, seen: SEEN('#th-inbox'), review: "document.getElementById('review-view').hidden" };
    await soonAll(CLOSED, 'closed: the page, the panel on Inbox');
    // the held request answered now, the review closed: nothing opens, and openReview throws nothing
    const answer = await rvAnswer;
    assert.equal(answer.status, 200, `the review's answer, read by Node: ${answer.body.slice(0, 200)}`);
    await p.ev(`window.__rvGo(${JSON.stringify(answer)}); void 0`);
    await soon('window.__rvLate', "the held review's answer given");
    await p.ev(FRAMES);
    assert.deepEqual(await p.ev("[RV, document.getElementById('review-view').hidden, location.hash.startsWith('#overview?'), window.__rvErr]"), [null, true, true, []], 'the late answer opens nothing and throws nothing');
    // opened again, answered at once: the loaded head carries the Close, and it closes the review
    await press(IN(`[data-open-review="${fx.r}"]`), 'Open the review again');
    await soonAll({ close: `!!document.querySelector('${RV_X}')`, loaded: `!${LOADING} && !!document.querySelector('#rv-head .rv-top .badge')`, open: "!document.getElementById('review-view').hidden" }, "the loaded review's close");
    await p.ev('window.__steady = {}; void 0');
    await soon(STEADY(RV_X), "the loaded review's close at rest");
    await p.click(RV_X);
    await soonAll(CLOSED, 'closed from the loaded review: the page, the panel on Inbox');
  });
});
