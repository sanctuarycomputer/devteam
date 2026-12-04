import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { AT_REST, FRAMES, SEEN, STEADY, TAB, open, showCard, toFilter } from './lib/dashboard-inbox-panel-fixture.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';

test('the Inbox in the panel (part 7 of 10: every control: q1)', { skip: SKIP, timeout: 600000 }, async (t) => {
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
    const gone = (id) => soon(`!document.querySelector(${JSON.stringify(IN(`[data-qcard="${id}"]`))})`, `${id}'s card left the Inbox`)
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
    assert.deepEqual(await p.ev(COUNTS), ['7', '9', '9'], 'the tab says q, 7; .tt and the title say 9');
    await p.ev('window.__stale = false; void 0');
    await gone(q1);
    // one redraw after the data says q1 is answered: Q's subject is no longer in the Inbox, so no pin of Q's in the panel
    await soon(`!RAW.questions.some((q) => q.id === '${q1}')`, 'the data without q1');
    await p.ev("document.getElementById('questions').firstElementChild.__old = 1; void 0");
    await soon("!document.getElementById('questions').firstElementChild?.__old", 'a redraw');
    await p.ev(FRAMES);
    assert.equal(await p.ev(`tlInboxHome(TL.threads.find((x) => x.id === '${Q}'))`), false, 'Q is no longer Inbox-home');
    assert.equal(await p.ev(`(() => { const b = ${PIN(Q)}; if (!b || b.hidden || !b.getClientRects().length) return false; const r = b.getBoundingClientRect(), k = document.getElementById('th-inbox').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return x >= k.left && x <= k.right && y >= k.top && y <= k.bottom; })()`), false, "no pin of Q's inside #th-inbox");

  });
});

test('the Inbox in the panel (part 9 of 10: every control: the secrets, the overrule and the lessons)', { skip: SKIP, timeout: 600000 }, async (t) => {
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
    const gone = (id) => soon(`!document.querySelector(${JSON.stringify(IN(`[data-qcard="${id}"]`))})`, `${id}'s card left the Inbox`)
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

    // the secrets: Post on q4, Reply on q5, Can't right now on q6
    const SECRET = IN(`#q-${q4} [data-secret]`);
    await show(`q:${q4}`, `q-${q4}`);
    await focusIn(SECRET, "q4's secret");
    await p.type('sk-test-4');
    await press(IN(`[data-post-secrets="${q4}"]`), "q4's Post");
    assert.deepEqual(await posted('/api/secret', q4), { id: q4, values: { KEY_4: 'sk-test-4' } }, 'the secret posted');
    await gone(q4);
    await show(`q:${q5}`, `q-${q5}`);
    await focusIn(IN(`textarea[data-q="${q5}"]`), "q5's note");
    await p.type('use the old key');
    await press(IN(`[data-reply="${q5}"]`), "q5's Reply");
    assert.equal((await posted('/api/answer', q5)).answer, 'use the old key', 'the reply');
    await gone(q5);
    await show(`q:${q6}`, `q-${q6}`);
    await press(IN(`[data-cant="${q6}"]`), "q6's Can't right now");
    assert.equal((await posted('/api/answer', q6)).answer, 'Can’t right now');
    await gone(q6);

    // Overrule on the defaulted question's Answered card
    await toFilter(p, soon, 'resolved');
    await show(`answered:${fx.defaulted}`, `a-${fx.defaulted}`);
    await focusIn(IN(`textarea[data-overrule="${fx.defaulted}"]`), 'the overrule box');
    await p.type('9090');
    await press(IN(`[data-overrule-send="${fx.defaulted}"]`), 'Overrule');
    assert.equal((await posted('/api/answer', fx.defaulted)).answer, '9090', 'overruled');
    await soon(`/Overruled: 9090/.test(document.getElementById('answered').textContent)`, 'the overrule said on its card');

    // the lessons: Keep it on L1 with its note, Retire it on L2
    await toFilter(p, soon, 'inbox');
    await show(`lesson:${fx.L1}`, `k-${fx.L1}`);
    await focusIn(IN(`textarea[data-know-note="${fx.L1}"]`), "L1's note");
    await p.type('only for card payments');
    await press(IN(`[data-know="${fx.L1}"][data-status="accepted"]`), "L1's Keep it");
    assert.deepEqual(await posted('/api/knowledge', fx.L1), { id: fx.L1, status: 'accepted', note: 'only for card payments' }, 'kept, with the note');
    await show(`lesson:${fx.L2}`, `k-${fx.L2}`);
    await press(IN(`[data-know="${fx.L2}"][data-status="retired"]`), "L2's Retire it");
    assert.deepEqual(await posted('/api/knowledge', fx.L2), { id: fx.L2, status: 'retired' }, 'retired');

  });
});
