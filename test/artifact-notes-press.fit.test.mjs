// kit-145: what a framed page can't do in the viewer: make a press of the owner's count that they didn't aim (spec, amendment 2).
// The page's own messages, real mouse, touch and keys, in headless Chrome, on the setup of fixtures/artifact-notes-viewer.
// Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// kit-1206: split from test/artifact-notes-press.test.mjs (A25, A26, A27, A27 (words))
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, FRAMES } from './fixtures/artifact-viewer/harness.mjs';
import { SHOT, ADDR, ROW, withFrame, V_C11, V_C12 } from './fixtures/artifact-notes-viewer/kit.mjs';
import { world } from './lib/kit-1206-artifact-notes-press.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 13 of 16: A25)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, AV_MAIN, openAt, has, tabOf, at } = await WORLD(t);
  await sub('A25: at phone, tablet and desktop widths every control of the bar is its own, inside the viewer', async () => {
    const V = await tabOf({ [N.trial]: ROW.C20(), [N.plans]: withFrame(ROW.C12(), ''), [N.onMain]: ROW.C20() });
    // the bar as full as it gets, set and measured in one go: a 34-character session, With, a note in the head, an
    // 80-character refusal, the Public tile with its globe
    const bad = (tile) => V.p.ev(`(() => {
      const $$ = (id) => document.getElementById(id), view = $$('artifact-view').getBoundingClientRect(), out = [];
      $$('av-where').textContent = AV.at === 'main' ? 'main' : 'plan-pricing-with-a-longer-name-34';
      $$('av-with').hidden = false; $$('av-with').textContent = 'With plan-pricing-with-a-longer-name-34';
      $$('e-avn').textContent = ${tile ? J('Not saved: there is no session that could take these notes for pricing just now.') : J('')};
      $$('av-note').hidden = ${!tile}; $$('av-note').textContent = 'Its page changed since';
      const w = document.querySelector('.av-pub-wrap'), was = w.innerHTML;
      w.innerHTML = ${tile ? J('<button class="ghost av-pill amber" id="zz-pub"><i class="icon-globe"></i>Public · update available</button>') : J('')};
      for (const id of ['av-prev', 'av-next', 'av-filter', 'av-handover', 'av-ver', 'av-reload', 'av-tab', 'av-more', 'av-close', ...(${!!tile} ? ['zz-pub'] : [])]) {
        const e = $$(id), r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
        if (!(r.width >= 10 && r.height >= 10)) out.push(id + ' has no size');
        else if (!e.contains(hit)) out.push(id + ' is under ' + (hit ? hit.id || hit.className || hit.tagName : 'nothing'));
        else if (r.left < view.left || r.right > view.right + 0.5 || r.bottom > view.bottom) out.push(id + ' is outside the viewer');
      }
      const bar = document.querySelector('.av-bar').getBoundingClientRect().height, row = $$('av-step').getBoundingClientRect().top >= $$('av-reload').getBoundingClientRect().bottom;
      if (view.width > 1100 ? bar !== 41 || row : bar <= 41 || !row) out.push('the bar is ' + bar + ' tall at ' + view.width + (row ? ', a row of notes' : ', one row'));
      w.innerHTML = was; $$('e-avn').textContent = ''; $$('av-note').hidden = true;
      return out; })()`);
    const found = [];
    for (const [head, at] of [[AV_WT, 'plan-pricing'], [AV_MAIN, 'main']]) {
      await V.size(1280, 800);
      await openAt(V, head, at);
      await has(V, '#av-handover', 'Hand over');
      for (const w of [320, 375, 390, 430, 601, 700, 768, 820, 1024, 1140, 1180, 1280]) {
        await V.size(w, 800);
        await V.p.ev(FRAMES);
        for (const tile of [false, true]) for (const x of await bad(tile)) found.push(`${w}${tile ? ' with the tile' : ''} on ${at}: ${x}`);
      }
      await V.p.ev(`(thGo({ th: 'open' }), true)`);
      for (const w of [1024, 1280, 1560]) {
        await V.size(w, 800);
        await V.soon(`(() => { const r = document.getElementById('artifact-view').getBoundingClientRect(), k = r.width; const was = window.__vw; window.__vw = k; return was === k && k < ${w} - 300; })()`, `setup: the panel narrows the viewer at ${w}`);
        for (const x of await bad(true)) found.push(`${w} with the panel on ${at}: ${x}`);
      }
      await V.p.ev(`(thGo({}), true)`);
    }
    assert.deepEqual(found, [], 'each control is its own');
    // with no notes the bar is one row at every width, as a preview's
    await V.size(700, 800);
    assert.deepEqual(await V.p.ev(`(() => { const n = document.getElementById('av-notes'), was = n.hidden; n.hidden = true; const b = document.querySelector('.av-bar'), r = [b.getBoundingClientRect().height, getComputedStyle(b).flexWrap, getComputedStyle(document.querySelector('.av-ver-wrap')).minWidth]; n.hidden = was; return r; })()`), [41, 'nowrap', '0px'], 'no notes: one row');
    // cut in the one-row bar
    await V.size(1280, 800);
    await openAt(V, AV_WT, 'plan-pricing');
    assert.ok(await V.p.ev(`(() => { const e = document.getElementById('av-with'); e.hidden = false; e.textContent = 'With ' + 'x'.repeat(80); return e.getBoundingClientRect().width <= 200; })()`), 'With is at most 200px in the one-row bar');
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 14 of 16: A26)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_MAIN, plant, openAt, text, tabOf, cardOf, holdPoll, at, counts } = await WORLD(t);
  await sub('A26: with all it can hold, the card keeps Show me, Resolve, the reply box and Send inside the window', async () => {
    const long = 'The trial button says what it does now, and the price under it reads as the plan page has it. '.repeat(4).slice(0, 300);
    const said = (n) => Array.from({ length: n }, (_, i) => ({ id: `u-${i}`, by: i % 2 ? 'supervisor' : 'owner', at: V_C12.addressed.at, refs: [], text: 'What is said here of the note is about as long as people write, some hundred and sixty characters of it, over a few lines of the card at its width, or so.' }));
    plant(N.onMain, V_C11.shot.stamp);
    const note = (turns, o = {}) => ({ ...ROW.C12({ addressed: ADDR({ note: long }), shot: SHOT({ anchor: 'hidden' }), ...o }), turns: said(turns) });
    const short = { addressed: ADDR({ note: 'Done.' }), shot: null, noshot: 'no-change' };
    const V = await tabOf({ [N.onMain]: note(2) });
    await openAt(V, AV_MAIN, 'main');
    await cardOf(V, N.onMain);
    await holdPoll(V);
    await V.p.ev(`(window.__replies['thread-accept-addressed'] = { body: { ok: true, out: '' } }, true)`);
    // a case: [its name, its row, what else is open in the card]
    const CASES = [
      ['all of it', note(2), { ask: true, ctx: true, pic: true, above: true }],
      ['a conversation', note(16), { ask: true, ctx: true, pic: true, above: true }],
      ['a conversation, its context open', note(16), { ctx: true, pic: true }],
      ['a conversation alone', note(16), { pic: true }],
      ['a short mark, one turn, the ask', note(1, short), { ask: true }],
      ['a short mark, sixteen turns', note(16, short), {}],
      ['no check, the ask', { ...ROW.C20(), turns: said(16) }, { ask: true, open: true }],
      ['no check, the context open', { ...ROW.C20(), turns: said(16) }, { ctx: true, open: true }],
      ['withdrawn', { ...ROW.C13(), unready: { ...ROW.C13().unready, reason: long }, turns: said(16) }, { open: true }],
    ];
    const bad = [];
    for (const [w, h] of [[1280, 800], [1280, 640], [390, 844], [320, 568]]) {
      await V.size(w, h);
      for (const [name, row, o] of CASES) {
        await V.rows({ [N.onMain]: row });
        await V.p.ev(`(() => {
          avStep.unseen = () => ${!!o.above}; avStep.off = ${o.above ? '{ id: TL.open, av: AV, gone: true }' : 'null'};
          tlDraw();
          const i = document.querySelector('#tl-card .tl-shot img');
          if (i) i.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="390" height="700"><rect width="390" height="700" fill="red"/></svg>');
          return true; })()`);
        if (o.pic) await V.soon(`document.querySelector('#tl-card .tl-shot img')?.naturalHeight === 700`, `setup: a tall picture (${name})`);
        await V.p.ev(FRAMES);
        for (const x of await V.p.ev(`(() => {
          ASK.q = ${o.ask ? `{ kind: 'menu', digest: 'd-26', token: 'tok', question: 'Which of the three should it be, with the words the terminal shows over several lines of it?', options: [1, 2, 3].map((n) => ({ n, label: 'Option ' + n + ', said at some length' })), hint: 'Enter to confirm' }` : 'null'};
          askDraw(); tlDraw();
          const card = document.getElementById('tl-card'), c = card.getBoundingClientRect(), out = [], $ = (s) => card.querySelector(s);
          if (card.querySelectorAll('.tl-nview').length !== ${o.above ? 2 : 0}) out.push('setup: the lines above');
          if (!!$('#tl-c-ctx .sj-card') !== true) out.push('setup: the card');
          if (card.querySelectorAll('[data-ask-option]').length !== ${o.ask ? 3 : 0}) out.push('setup: the ask');
          if (card.querySelectorAll('.tl-turn').length !== ${row.turns.length}) out.push('setup: the turns');
          if (!!$('.tl-addr') === ${!!o.open}) out.push('setup: the block');
          // (a held Resolve is see-through, and drawn above what covers it: asked as it is once settled)
          $('[data-tl-accept]')?.classList.remove('waiting');
          for (const s of [...${o.open ? '[]' : `['.tl-addr [data-tl-show]', '.tl-addr [data-tl-accept]']`}, '#tl-c-text', '[data-tl-send]']) {
            const e = $(s), r = e.getBoundingClientRect();
            if (!(r.width > 10 && r.height > 10) || r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || r.bottom > c.bottom) { out.push(s + ' is at ' + [r.left, r.top, r.right, r.bottom].map(Math.round) + ', the card ' + Math.round(c.top) + ' to ' + Math.round(c.bottom)); continue; }
            for (const f of [0.15, 0.5, 0.85]) { const hit = document.elementFromPoint(r.left + r.width * f, r.top + r.height * f); if (!e.contains(hit)) { out.push(s + ' is under ' + (hit ? hit.id || hit.className || hit.tagName : 'nothing')); break; } }
          }
          const turns = $('.tl-turns').getBoundingClientRect().height, least = ${o.open && !o.ask ? 60 : 0};
          const parts = [${o.open ? '' : `['.tl-words', 54], `}${o.ask ? `['#tl-c-ask', 44], ` : ''}${o.ctx ? `['#tl-c-ctx', 44], ` : ''}${name === 'withdrawn' ? `['#tl-c-note > div', 36]` : ''}];
          for (const [s, floor] of parts) {
            const e = $(s), r = e?.getBoundingClientRect();
            if (!r || r.height < floor) { out.push(s + ' is ' + r?.height + ' tall'); continue; }
            if (e.scrollHeight > e.clientHeight + 1 && turns > least + 1) out.push(s + ' scrolls while the turns have ' + turns);
            e.scrollTop = 99999;
            const last = [...e.querySelectorAll('*')].reduce((m, x) => Math.max(m, x.getBoundingClientRect().height ? x.getBoundingClientRect().bottom : 0), 0);
            if (last > r.bottom + 0.5) out.push(s + ' does not scroll to its end: ' + last + ' past ' + r.bottom);
            e.scrollTop = 0;
          }
          // one part after another, none over the next
          const blocks = ['#tl-c-note > div', '.tl-words', '.tl-addr > .row-inline', '#tl-c-ask', '#tl-c-ctx', '.tl-turns', '.tl-compose'].map($).filter((e) => e && e.getBoundingClientRect().height > 0);
          for (const e of blocks) for (const x of blocks) { const a = e.getBoundingClientRect(), b = x.getBoundingClientRect(); if (e !== x && !e.contains(x) && !x.contains(e) && a.top < b.top && a.bottom > b.top + 0.5) out.push((e.id || e.className) + ' lies over ' + (x.id || x.className)); }
          const i = $('.tl-shot img')?.getBoundingClientRect();
          if (${!!o.pic} && (i?.width !== 160 || i.height > 120)) out.push('the picture is ' + i?.width + ' by ' + i?.height);
          return out; })()`)) bad.push(`${w}x${h}, ${name}: ${x}`);
      }
    }
    assert.deepEqual(bad, [], 'in reach at every size');
    // and Resolve takes a real press there
    await V.size(1280, 800);
    await V.rows({ [N.onMain]: note(16) });
    await V.p.ev(`(avStep.unseen = () => false, avStep.off = null, tlDraw(), true)`);
    await counts(V, '#tl-card [data-tl-accept]', `window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'a conversation, its context open: Resolve posts');
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 15 of 16: A27)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, plant, openAt, text, has, tabOf, cardOf, holdPoll } = await WORLD(t);
  await sub('A27: the filter without storage; Tab in the picture; a sha of 64; a missing picture asked for again', async () => {
    const sha64 = '3f7c2a9e1b0d4c5f6a7b8c9d0e1f2a3b4c5d6e7f3f7c2a9e1b0d4c5f6a7b8c9d', stamp = '20261120-100900000';
    const V = await tabOf({ [N.trial]: ROW.C12({ addressed: ADDR({ sha: sha64 }), shot: SHOT({ sha: sha64, dark: true, stamp }) }), [N.plans]: ROW.C20() });
    await openAt(V, AV_WT, 'plan-pricing');
    // storage that refuses
    await V.p.ev(`(Storage.prototype.setItem = () => { throw new Error('refused'); }, true)`);
    for (const f of ['all', 'open', 'all']) {
      await V.p.ev(`(() => { const s = document.getElementById('av-filter'); s.value = ${J(f)}; s.dispatchEvent(new Event('change', { bubbles: true })); tlDraw(); return true; })()`);
      assert.deepEqual(await V.p.ev(`[avStep.filter(), document.getElementById('av-filter').value]`), [f, f], `the filter's choice (${f}) holds with storage refusing`);
    }
    // a picture the server hasn't: said, not asked for again within 30 s, then asked once and shown when it is there
    await cardOf(V, N.trial);
    await holdPoll(V);
    const gone = `${text('#tl-card')}.includes('Picture not on this machine')`, there = `!!document.querySelector('#tl-card .tl-shot img')`;
    assert.ok(await V.settle(gone, 5000), 'setup: the picture is missing');
    assert.match(await V.p.ev(text('#tl-card .by')), / · 3f7c2a9$/, 'a sha of 64, cut to 7');
    await V.p.ev(`(() => { const d = Date.now, I = window.Image; window.__late = 0; Date.now = () => d() + window.__late; window.__asks = 0; window.Image = function () { window.__asks++; return new I(); }; return true; })()`);
    plant(N.trial, stamp, ['light', 'dark']);
    await V.p.ev('(window.__late = 28000 - 5000, tlDraw(), tlDraw(), true)');
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual(await V.p.ev(`[window.__asks, ${there}]`), [0, false], 'not asked for again within 30 s');
    await V.p.ev('(window.__late = 31000, tlDraw(), tlDraw(), true)');
    assert.ok(await V.settle(there, 4000), 'asked for again after 30 s, and shown');
    assert.equal(await V.p.ev('window.__asks'), 1, 'asked once');
    assert.ok(await V.settle(`${text('#tl-card .tl-shot-cap')}.includes(' · 3f7c2a9 ')`, 2000), "the caption's sha, cut to 7");
    // Tab stays in the picture's dialog
    await V.p.click('#tl-card .tl-shot');
    await has(V, '#av-shot', 'the picture');
    assert.equal(await V.p.ev(`document.getElementById('av-shot').getAttribute('aria-modal')`), 'true', 'modal');
    const on = `(() => { const e = document.activeElement; return document.getElementById('av-shot').contains(e) ? e.dataset.shot ?? 'close' : 'out: ' + (e.id || e.tagName); })()`;
    const tab = async (back) => { const k = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: back ? 8 : 0 }; await V.p.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k }); await V.p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); return V.p.ev(on); };
    const went = [await V.p.ev(on)];
    for (let i = 0; i < 4; i++) went.push(await tab(false));
    for (let i = 0; i < 4; i++) went.push(await tab(true));
    assert.deepEqual(went, ['close', 'light', 'dark', 'close', 'light', 'close', 'dark', 'light', 'close'], 'Tab and Shift+Tab stay in the dialog');
    // from none of its buttons: Tab to the first, Shift+Tab to the last
    for (const [back, to] of [[false, 'light'], [true, 'close']]) {
      await V.p.ev('(document.activeElement.blur(), true)');
      assert.equal(await tab(back), to, 'from outside, ' + (back ? 'back' : 'on'));
    }
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 16 of 16: A27 (words))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, openAt, shown, text, has, tabOf, acts } = await WORLD(t);
  await sub('A27: words that were not typed are said, whole or in the title, until 10 s, the next press or a refusal', async () => {
    const V = await tabOf({ [N.trial]: ROW.C20(), [N.plans]: ROW.C20() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-handover', 'the pill');
    const WORDS = 'Not typed: plan-pricing has no pane. It waits in its messages until plan-pricing or the supervisor reads it.';
    const said = `[document.getElementById('e-avn').textContent, document.getElementById('e-avn').title]`;
    const hand = async (body, o = {}) => { await V.rows({ [N.trial]: ROW.C20(), [N.plans]: ROW.C20() }); await V.p.ev(`(AV.handed = null, window.__replies['artifact-handoff'] = ${J({ body, ...o })}, tlDraw(), true)`); const n = (await acts(V, 'artifact-handoff')).length; await V.p.ev(`(document.getElementById('av-handover').click(), true)`); await V.soon(`window.__posts.filter((x) => x.action === 'artifact-handoff').length > ${n}`, 'setup: posted'); };
    const no = { to: 'plan-pricing', typed: false, count: 2 };
    for (const w of [1280, 390]) {
      await V.size(w, 800);
      await hand(no);
      assert.ok(await V.settle(`${said}.join('|') === ${J([WORDS, WORDS].join('|'))}`, 3000), `said at ${w}, its whole words in the title (${J(await V.p.ev(said))})`);
      assert.equal(await V.p.ev(text('#av-with')), 'With plan-pricing', `With plan-pricing at ${w}`);
      assert.ok(await V.p.ev(shown('#e-avn')), `it shows at ${w}`);
    }
    // the next press: gone as it starts
    await hand({ to: 'plan-pricing', typed: true, count: 2 }, { wait: 800 });
    assert.deepEqual(await V.p.ev(said), ['', ''], 'gone at the next press');
    await V.soon(`${text('#av-with')} === 'With plan-pricing'`, 'setup: answered');
    assert.deepEqual(await V.p.ev(said), ['', ''], 'typed: nothing said');
    // a refusal takes its place, and isn't cleared when the words' time is up
    await V.p.ev(`(() => { const s = window.setTimeout; window.__timers = []; window.setTimeout = (f, ms, ...a) => { if (ms === 10000) window.__timers.push(f); return s(f, ms, ...a); }; return true; })()`);
    await hand(no);
    assert.ok(await V.settle(`${said}[0] === ${J(WORDS)} && window.__timers.length > 0`, 3000), 'said again');
    await hand({ error: 'x' }, { status: 400 });
    assert.ok(await V.settle(`${said}[0] === 'Not saved: x'`, 3000), 'a refusal takes its place');
    await V.p.ev('(window.__timers.forEach((f) => f()), true)');
    assert.deepEqual(await V.p.ev(said), ['Not saved: x', 'Not saved: x'], 'the refusal outlives the words\' 10 s');
    // 10 s
    await V.p.ev('(window.__timers = [], true)');
    await hand(no);
    assert.ok(await V.settle(`${said}[0] === ${J(WORDS)} && window.__timers.length > 0`, 3000), 'said once more');
    await V.p.ev('(window.__timers.forEach((f) => f()), true)');
    assert.deepEqual(await V.p.ev(said), ['', ''], 'gone after 10 s');
    // an answer that comes once another version is shown is not said there
    await hand(no, { wait: 800 });
    await V.p.ev(`showArtifact('pricing', 'main', { picked: true }); void 0`);
    await V.soon(`AV?.at === 'main'`, 'setup: main is shown');
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual(await V.p.ev(said), ['', ''], 'a late answer is not said of another version');
    await V.p.ev(`showArtifact('pricing', 'plan-pricing', { picked: true }); void 0`);
    await has(V, '#av-handover', 'the pill again');
    // a count of none says nothing of typing
    await hand({ to: 'plan-pricing', typed: false, count: 0 });
    await V.soon(`${text('#av-with')} === 'Nothing to hand over'`, 'setup: none');
    assert.deepEqual(await V.p.ev(said), ['', ''], 'none handed over: nothing said of typing');
  });
});
