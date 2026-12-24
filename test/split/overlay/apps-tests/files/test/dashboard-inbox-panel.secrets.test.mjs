import { test as nodeTest } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { AT_REST, SEEN, STEADY, TAB, open, showCard, toFilter } from './lib/dashboard-inbox-panel-fixture.mjs';

// kit-1003: threads-core runs as apps/dashboard/lib-dist/ modules, the port of the dashboard page's threads-core block;
// with no lib-dist/, every test skips locally; under CI the file fails
const LIB = new URL('../apps/dashboard/lib-dist/', import.meta.url);
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';

test('the Inbox in the panel (part 8 of 9: every control: the secrets, the overrule and the lessons)', { skip: SKIP, timeout: 600000 }, async (t) => {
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
      // the card leaves at the press (kit-734); the pane's Back and the Resolved rows move only with the draw of the answer
      .then(() => soon(`FEED.d?.ooda?.answered?.some((q) => q.id === '${id}')`, `${id}'s answer drawn in the feed`))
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
    // Reply posts the note alone, never a pick (kit-1694)
    { const b = await posted('/api/answer', q5); assert.deepEqual([Object.hasOwn(b, 'choice'), b.answer], [false, 'use the old key'], 'the reply: no choice key'); }
    await gone(q5);
    await show(`q:${q6}`, `q-${q6}`);
    await press(IN(`[data-cant="${q6}"]`), "q6's Can't right now");
    // Can't right now goes as the pick, the note apart (kit-1694)
    { const b = await posted('/api/answer', q6); assert.deepEqual([b.choice, b.answer], ['Can’t right now', '']); }
    await gone(q6);

    // Overrule on the defaulted question's Answered card
    await toFilter(p, soon, 'resolved');
    await show(`answered:${fx.defaulted}`, `a-${fx.defaulted}`);
    await focusIn(IN(`textarea[data-overrule="${fx.defaulted}"]`), 'the overrule box');
    await p.type('9090');
    await press(IN(`[data-overrule-send="${fx.defaulted}"]`), 'Overrule');
    assert.equal((await posted('/api/answer', fx.defaulted)).answer, '9090', 'overruled');
    await soon(`/Overruled: 9090/.test(document.getElementById('toasts')?.textContent ?? '')`, 'the overrule said in its toast');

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
