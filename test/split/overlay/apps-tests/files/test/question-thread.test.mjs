// kit-1128 (apps tree copy; ruling d-20261202-215223642): main's test with only E1's source read changed: E1 reads the
// app's lib/words-plain.ts and lib/review-page.ts, types stripped, in place of index.html; every assert as main's.
// A question's view (kit-715, design question-threads.md "A question's view", owner decisions D2 and D4): a question
// opened from the Inbox feed shows its context at the top and its whole answer pinned at the bottom (at most 60% of the
// panel, scrolling inside, Answer always in view); what it posts is what kit-100's card posted for the same picks; Ask
// about this swaps to the question's own thread in the panel, with Back and no Resolve. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: this file keeps "its context" and "one answer layout"; the rest are test/question-thread.<part>.test.mjs; the project and the helpers are test/lib/kit-1208-question-thread.mjs.
import { test } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { open, openRow, part, rectOf, card, fresh, SEEN } from './lib/kit-1208-question-thread.mjs';
// kit-1958: a case that reads the app's .ts through node:module's stripTypeScriptTypes skips on Node 18 and 20,
// which lack it, as test/apps-data-later.test.mjs does; on 22 and later a missing one fails the case
const NO_STRIP = Number(process.versions.node.split('.')[0]) < 22 ? 'Node 18 and 20 have no node:module stripTypeScriptTypes to read the app\'s .ts with' : false;

// kit-1378: the view at rest before one box is measured against another: the fonts in, no note box's growth frame
// pending (CB_FRAME, compound-box; a page without it skips that part), and no animation unfinished on any box holding one of sels.
// The panel's opening slide moves the boxes, and two reads a frame apart put Answer 4 px inside the note box on CI.
const atRest = (...sels) => `document.fonts.status === 'loaded' && (typeof CB_FRAME !== 'number' || CB_FRAME === 0) && ${JSON.stringify(sels)}.every((s) => { const e = document.querySelector(s); return !!e && !document.getAnimations().some((a) => a.playState !== 'finished' && a.effect?.target instanceof Element && a.effect.target.contains(e)); })`;

test('question view: its context open at the top, the whole answer pinned at the bottom', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t, ['qA', 'qD', 'q8', 'qL', 'Tq']);
  const { p, soon, fx } = P;
  await openRow(P, fx.qA);
  await t.test('A1 the context at the top: subject line, badge, risk, age, the question, its context', async () => {
    await soon(atRest(`#q-${fx.qA} .qv-ctx`, `#q-${fx.qA} .qv-bar`), 'the view at rest');
    // both boxes from one layout (kit-1378)
    const [ctx, bar] = await p.ev(`[${part(fx.qA, '.qv-ctx')}, ${part(fx.qA, '.qv-bar')}]`);
    assert.ok(ctx && bar && ctx.bottom <= bar.top + 1, `the context (${JSON.stringify(ctx)}) above the answer (${JSON.stringify(bar)})`);
    assert.match((await p.ev(part(fx.qA, '.qv-ctx .qv-subject')))?.text ?? '', /Launch checkout/, 'the subject line names the goal (qSubject, qt-subject)');
    assert.equal(await p.ev(`typeof qSubject === 'function' && qSubject(DATA.questions.find((q) => q.id === ${JSON.stringify(fx.qA)})).includes('qv-subject')`), true, 'the line comes from qSubject');
    assert.equal((await p.ev(part(fx.qA, '.qv-ctx .badge')))?.text, 'Your decision');
    assert.equal((await p.ev(part(fx.qA, '.qv-ctx .qv-risk')))?.text, 'risk high');
    assert.match((await p.ev(part(fx.qA, '.qv-ctx .qv-age')))?.text ?? '', /^asked (now|\d+[mhd] ago)$/);
    assert.equal((await p.ev(part(fx.qA, '.qv-ctx h4')))?.text, 'Which processor?');
    assert.equal((await p.ev(part(fx.qA, '.qv-ctx .ctx')))?.text, 'Two processors were priced last week.');
  });
  await t.test('A2 the choices with detail, the recommended one preselected, Recommended · N% sure, Why recommended, Something else', async () => {
    const got = await p.ev(`(() => { const b = ${card(fx.qA)}?.querySelector('.qv-bar .qv-body'); if (!b) return null; return [...b.querySelectorAll('.choice')].map((c) => ({ label: c.querySelector('b')?.textContent, checked: c.querySelector('input').checked, tag: c.querySelector('.tag')?.textContent ?? null, d: c.querySelector('.d')?.textContent ?? null, why: c.querySelector('.qv-why')?.textContent.replace(/\\s+/g, ' ').trim() ?? null })); })()`);
    assert.ok(got, 'the choices are in the pinned answer');
    assert.deepEqual(got.map((c) => [c.label, c.checked, c.tag]), [['Stripe', true, 'Recommended · 80% sure'], ['Adyen', false, null], ['Mollie', false, null], ['Something else', false, null]]);
    assert.deepEqual(got.slice(0, 3).map((c) => c.d), ['The one we know.', 'Cheaper at volume.', 'Strong in the EU.']);
    // the evidence ids linked as the page links ids (linkify's idLink: a shortened code text, the full id in the href)
    assert.ok(got[0].why?.startsWith('Why recommended: '), `the why line: ${got[0].why}`);
    assert.deepEqual(await p.ev(`[...${card(fx.qA)}.querySelectorAll('.qv-bar .qv-why a')].map((a) => a.getAttribute('href'))`), [`#observation/${encodeURIComponent(fx.o)}`], 'the why line links the evidence in full');
    assert.equal(await p.ev(`picks[${JSON.stringify(fx.qA)}] ?? null`), 'Stripe', 'the preselected pick is the one a press sends');
  });
  await t.test('A3 the door line opens with a bold Two-way door. or One-way door., and no Stakes label', async () => {
    assert.match((await p.ev(part(fx.qA, '.qv-bar .qv-door')))?.text ?? '', /^Two-way door\. /);
    assert.equal(await p.ev(`${card(fx.qA)}?.querySelector('.qv-door > b:first-child')?.textContent ?? null`), 'Two-way door.');
    assert.equal(await p.ev(`/Stakes/.test(${card(fx.qA)}.textContent)`), false);
  });
  await t.test('A4 what it approves, the default and its deadline', async () => {
    assert.match((await p.ev(part(fx.qA, '.qv-bar .qv-approves')))?.text ?? '', /^Your answer approves each of these, once: chore-receipts, chore-refunds$/);
    assert.match((await p.ev(part(fx.qA, '.qv-bar .qv-default')))?.text ?? '', /^If you don’t answer by .+, the supervisor goes with: Stripe$/);
  });
  await t.test('A5 the note box holds the standing-rule checkbox, Answer to its right, in view', async () => {
    await soon(atRest(`#q-${fx.qA} .qv-bar .qv-row .cbox`, `#q-${fx.qA} .qv-bar .qv-row button[data-answer]`), 'the answer row at rest');
    // the box, Answer and the panel from one layout (kit-1378)
    const [box, ans, body] = await p.ev(`[${rectOf(`#q-${fx.qA} .qv-bar .qv-row .cbox`)}, ${rectOf(`#q-${fx.qA} .qv-bar .qv-row button[data-answer]`)}, ${rectOf('#th-body')}]`);
    assert.ok(box && ans && ans.left >= box.right - 1 && ans.bottom <= box.bottom + 2 && ans.top >= box.top - 2 - ans.height, `Answer (${JSON.stringify(ans)}) right of the box (${JSON.stringify(box)})`);
    assert.equal(await p.ev(`!!${card(fx.qA)}.querySelector('.qv-row .cbox input[data-rulebox]')`), true, 'the standing rule inside the box');
    assert.ok(ans.bottom <= body.bottom + 1 && ans.top >= body.top, 'Answer is in the panel\'s view');
  });
  await t.test('A6 a one-way door: One-way door. and No default, because: a one-way door waits for you.', async () => {
    await fresh(P, fx.qD);
    assert.equal((await p.ev(part(fx.qD, '.qv-ctx .badge')))?.text, 'One-way door');
    assert.equal(await p.ev(`${card(fx.qD)}?.querySelector('.qv-door > b:first-child')?.textContent ?? null`), 'One-way door.');
    assert.equal((await p.ev(part(fx.qD, '.qv-bar .qv-default')))?.text, 'No default, because: a one-way door waits for you.');
  });
  await t.test('A7 eight long choices: the answer stops at 60% of the panel, scrolls inside, Answer in view', async () => {
    await fresh(P, fx.q8);
    const body = await p.ev(rectOf('#th-body'));
    const bar = await p.ev(rectOf(`#q-${fx.q8} .qv-bar`));
    assert.ok(bar, 'the pinned answer');
    const share = bar.height / body.height;
    assert.ok(Math.abs(share - 0.6) <= 0.02, `the answer is ${(share * 100).toFixed(1)}% of the panel`);
    assert.equal(await p.ev(`(() => { const b = ${card(fx.q8)}.querySelector('.qv-body'); return b.scrollHeight > b.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(b).overflowY); })()`), true, 'its middle scrolls inside');
    const ans = await p.ev(rectOf(`#q-${fx.q8} button[data-answer]`));
    assert.ok(ans.top >= body.top && ans.bottom <= body.bottom + 1, 'Answer in view');
    await p.ev(`document.getElementById('th-body').scrollTop = 1e6; ${card(fx.q8)}.querySelector('.qv-body').scrollTop = 1e6; void 0`);
    const ans2 = await p.ev(rectOf(`#q-${fx.q8} button[data-answer]`));
    assert.ok(ans2.top >= body.top && ans2.bottom <= body.bottom + 1, 'Answer still in view, scrolled');
  });
  await t.test('A7b a long context and its answer at 390×700: the context\'s last line reachable by scrolling, Answer in view', async () => {
    await P.size(390, 700);
    await fresh(P, fx.qL);
    const body = await p.ev(rectOf('#th-body'));
    const seen = (r) => !!r && r.top >= body.top && r.bottom <= body.bottom + 1;
    // the context's last line, as a box (a text node of its own: qblock puts a <br> between lines)
    const last = `(() => { const c = ${card(fx.qL)}?.querySelector('.qv-ctx .ctx'); if (!c) return null; const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.textContent.trim() === 'Context line 40 of 40.') { const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; } return null; })()`;
    const frame = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';
    const bar0 = await p.ev(rectOf(`#q-${fx.qL} .qv-bar`)), last0 = await p.ev(last);
    assert.ok(bar0 && last0 && last0.bottom > Math.min(bar0.top, body.bottom),`the last line (${JSON.stringify(last0)}) starts out of sight, under or past the answer (${JSON.stringify(bar0)})`);
    // its answer is long too: at its cap, 60% of #th-body's content height, its middle scrolling inside
    const cap = await p.ev(`(() => { const t = document.getElementById('th-body'), cs = getComputedStyle(t), b = ${card(fx.qL)}.querySelector('.qv-bar'), m = b.querySelector('.qv-body'); return { bar: b.getBoundingClientRect().height, content: t.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), sh: m.scrollHeight, ch: m.clientHeight }; })()`);
    assert.ok(Math.abs(cap.bar - 0.6 * cap.content) <= 0.02 * cap.content && cap.sh > cap.ch, `the answer at its cap, its middle scrolling (${JSON.stringify(cap)})`);
    const ans = await p.ev(rectOf(`#q-${fx.qL} button[data-answer]`));
    assert.ok(seen(ans), `Answer in view at the top (${JSON.stringify(ans)}, the panel ${JSON.stringify(body)})`);
    await p.ev(`document.getElementById('th-body').scrollTop = 1e6; void 0`);
    await p.ev(frame);
    const bar = await p.ev(rectOf(`#q-${fx.qL} .qv-bar`)), end = await p.ev(last);
    assert.ok(end && end.top >= body.top && end.bottom <= bar.top + 1, `the last line (${JSON.stringify(end)}) shown above the answer (${JSON.stringify(bar)}), scrolled`);
    const ans2 = await p.ev(rectOf(`#q-${fx.qL} button[data-answer]`));
    assert.ok(seen(ans2), `Answer still in view while it is (${JSON.stringify(ans2)})`);
    // the answer never overflows sideways: nothing in it wider than it, and it ends inside the panel
    const side = await p.ev(`(() => { const b = ${card(fx.qL)}.querySelector('.qv-bar'); return { sw: b.scrollWidth, cw: b.clientWidth, right: b.getBoundingClientRect().right }; })()`);
    assert.ok(side.sw <= side.cw + 1 && side.right <= body.right + 1, `the answer fits the panel's width (${JSON.stringify(side)}, the panel's right ${body.right})`);
  });
});

test('question view: one answer layout in qt-question, taking a question and a heading', { skip: NO_STRIP }, async () => {
  // the apps tree has no index.html: its two files that hold these functions, types stripped (the blanks stripping leaves
  // before ) or , dropped, as the kit's copies' stripped helper does) and export dropped at each line's start
  const { default: module } = await import('node:module');
  const stripped = (rel) => module.stripTypeScriptTypes(fs.readFileSync(new URL(`../apps/dashboard/src/${rel}`, import.meta.url), 'utf8')).replace(/ +(?=[),])/g, '').replace(/^export /gm, '');
  const html = `${stripped('lib/words-plain.ts')}\n${stripped('lib/review-page.ts')}`;
  const region = html.match(/\/\* qt-question start \*\/([\s\S]*?)\/\* qt-question end \*\//)?.[1] ?? '';
  assert.match(region, /^function qAnswer\(q, heading\b/m, 'E1 qAnswer(q, heading, …) is defined in qt-question');
  const qc = html.match(/^function questionCard\([\s\S]*?^}/m)?.[0] ?? '';
  const rc = html.match(/^function reviewCard\([\s\S]*?^}/m)?.[0] ?? '';
  assert.match(qc, /qAnswer\(q, /, 'E2 questionCard draws its answer with qAnswer');
  assert.match(rc, /qAnswer\(q, /, 'E3 reviewCard draws its answer with qAnswer');
});
