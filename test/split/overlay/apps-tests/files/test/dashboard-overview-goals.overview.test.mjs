import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive, cleanup } from './lib/chrome.mjs';
import { DATA_PATCH, checkSeeded, goalsFixture, openOn, pulseFixture } from './lib/dashboard-overview-goals-fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(here, '..', 'apps', 'dashboard', 'lib-dist', 'lib');
const GOALS_BLOCK = path.join(LIB, 'goals-block.js'), HELLO = path.join(LIB, 'overview-hello.js'), SCORE = path.join(LIB, 'overview-score.js');
// with no lib-dist/ build, the module cases skip locally; under CI the file fails
const UNBUILT = [GOALS_BLOCK, HELLO, SCORE].every((f) => fs.existsSync(f)) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT && !o.skip ? { ...o, skip: UNBUILT } : o, fn); };
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' };
// Overview's ten tiles, in the mock's STATS order; bugs merged only with a production sensor
const NUMBERS = ['done', 'forecast finish', 'workers active', 'blocked', 'median cycle', 'cost per ticket', 'spend', 'open questions', 'answer rate (14d)', 'bugs merged'];
const BUGS_TIP = 'A production error traced to a merged change, or one you reported. Shown once the project has a production sensor.';
const AUTONOMY_TIP = 'The mean of the Trust, Efficiency and Orientation Scores, weighted equally; – until all three exist';
// the four score fields as a test reads them, on its own (not the page's table): [label, path, place of its %]
const SCORES = [['autonomy score', ['autonomy_score'], ['this_week']], ['trust score', ['autonomy', 'decisions'], ['score', 'this_week']], ['efficiency score', ['efficiency'], ['score', 'this_week']], ['orientation score', ['orientation'], ['score', 'this_week']]];
const dig = (o, ks) => ks.reduce((a, k) => (a && typeof a === 'object' ? a[k] : undefined), o);
// a patch of /api/data that sets the four fields, as merged by the init script: { autonomy_score, autonomy: { decisions }, efficiency, awareness }
const scorePatch = (recs) => ({ autonomy_score: recs[0], autonomy: { decisions: recs[1] }, efficiency: recs[2], orientation: recs[3] });

test('overview: header, sections, numbers, autonomy, goals, needs you, commit history', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-overview-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env, ids } = goalsFixture(base, 'overview-page');
  // hello fails until the test lets it answer (P11); a worker cap so Workers reads "n of cap"
  const { p, soon, port, go } = await openOn(later, root, env, { init: { data: { ...DATA_PATCH(), caps: { max_active_tickets: 3 } }, hello: { pulse: pulseFixture() }, failHello: true } });
  const served = await checkSeeded(port, ids);
  await go('#overview');
  const OV = "document.querySelector('#overview')";
  await soon(`!!${OV}.querySelector('.ov-head h2') && !!${OV}.querySelector('.sec')`, 'the Overview header and sections');
  assert.equal(await p.ev(`${OV}.classList.contains('no-shell')`), false, 'Overview is on the shell');

  // the header: name, summary, the status pill at the far right; unknown until hello answers
  const head = `${OV}.querySelector('.ov-head')`;
  assert.equal(await p.ev(`${head}.querySelector('h2').textContent`), 'overview-page');
  assert.equal(await p.ev(`${head}.lastElementChild.innerHTML`), await p.ev(`statusPill('unknown')`), 'unknown while hello fails');
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(await p.ev(`${head}.lastElementChild.innerHTML`), await p.ev(`statusPill('unknown')`), 'still unknown through polls while hello fails');
  await p.ev('window.__failHello = false');
  await soon(`${head}.lastElementChild.innerHTML === statusPill('waiting')`, 'the pill once hello answers');
  assert.ok(await p.ev(`${head}.lastElementChild.classList.contains('ov-pill')`));
  // a failed hello after an answer: unknown again (spec §1), then waiting once it answers again
  await p.ev('window.__failHello = true');
  await soon(`${head}.lastElementChild.innerHTML === statusPill('unknown')`, 'the pill once hello fails again');
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(await p.ev(`${head}.lastElementChild.innerHTML`), await p.ev(`statusPill('unknown')`), 'still unknown through polls while hello fails');
  await p.ev('window.__failHello = false');
  await soon(`${head}.lastElementChild.innerHTML === statusPill('waiting')`, 'waiting once hello answers again');
  const sum = await p.ev(`${head}.querySelector('.sum').textContent`);
  assert.match(sum, /^\d+ questions? · \d+ tickets? in flight$/);
  assert.match(sum, /^3 questions · 2 tickets in flight$/, 'three open questions; t1a and t2a are in flight');
  const edge = await p.ev(`(() => { const h = ${head}, pill = h.lastElementChild.firstElementChild; return { h: h.getBoundingClientRect().right, p: pill.getBoundingClientRect().right }; })()`);
  assert.ok(Math.abs(edge.h - edge.p) < 1, `the pill's right edge meets the header's: ${JSON.stringify(edge)}`);

  // the sections, in order, each label monospace
  const labels = await p.ev(`[...${OV}.querySelectorAll('.sec > .lbl')].map((l) => ({ t: l.textContent, f: getComputedStyle(l).fontFamily }))`);
  assert.deepEqual(labels.map((l) => l.t), ['Status', 'Numbers', 'Autonomy', 'Goals', 'Needs you', 'Recent activity', 'Commit history']);
  for (const l of labels) assert.match(l.f, /monospace/, `${l.t} is monospace`);
  // the down banner stays, above the sections
  assert.ok(await p.ev(`(() => { const b = document.getElementById('down-banner'); return ${OV}.contains(b) && !!(b.compareDocumentPosition(${OV}.querySelector('.sec')) & Node.DOCUMENT_POSITION_FOLLOWING); })()`), 'the down banner above the sections');
  const secOf = (name) => `[...${OV}.querySelectorAll('.sec')].find((s) => s.querySelector('.lbl').textContent === ${JSON.stringify(name)})`;

  // Status: Supervisor from /api/threads' question as askSet keeps it (P12), else hello's last activity
  const row = (name) => p.ev(`(() => { const r = [...${secOf('Status')}.querySelectorAll('.rowline')].find((x) => x.querySelector('.t').textContent === ${JSON.stringify(name)}); return r ? { r: r.querySelector('.r').textContent, dot: r.querySelector('.dot').className } : null; })()`);
  assert.deepEqual(await p.ev(`[...${secOf('Status')}.querySelectorAll('.rowline .t')].map((x) => x.textContent)`), ['Supervisor', 'Workers', 'Queue', 'Planners', 'Sensors']);
  // hello's last activity two minutes before now (the fixture's was set before the project was seeded)
  await p.ev(`window.__patchHello.pulse.last_activity = new Date(Date.now() - 120000).toISOString(); void 0`);
  await soon(`/^last moved 2 min ago$/.test(${secOf('Status')}.querySelector('.rowline .r').textContent)`, 'the green last-moved line');
  assert.equal((await row('Supervisor')).dot, 'dot green');
  await p.ev(`window.__patchThreads = { supervisor: { question: { kind: 'dialog', digest: 'dg-1', text: 'Allow this command?' } } }`);
  await soon(`ASK.q?.digest === 'dg-1' && ${secOf('Status')}.querySelector('.rowline .r').textContent === 'stopped at a prompt'`, 'a dialog: stopped at a prompt');
  assert.equal((await row('Supervisor')).dot, 'dot red');
  await p.ev(`window.__patchThreads = { supervisor: { question: { kind: 'limit', digest: 'dg-2', text: 'Usage limit reached' } } }`);
  await soon(`${secOf('Status')}.querySelector('.rowline .r').textContent === 'at a usage limit'`, 'a usage limit');
  assert.equal((await row('Supervisor')).dot, 'dot amber');
  await p.ev(`window.__patchThreads = { supervisor: { question: null } }`);
  await soon(`/^last moved /.test(${secOf('Status')}.querySelector('.rowline .r').textContent)`, 'none: the green line again');
  assert.equal((await row('Supervisor')).r, 'last moved 2 min ago');
  assert.equal((await row('Workers')).r, '2 of 3');
  const gs = await p.ev('DATA.graph_shape');
  assert.equal((await row('Queue')).r, `${gs.open} open, ${gs.depth} deep, ${gs.width} wide`, 'the open graph\'s shape, beside Workers');
  const planners = await p.ev('DATA.planners.length');
  assert.equal((await row('Planners')).r, planners ? `${planners} planning` : 'none');
  assert.equal((await row('Sensors')).r, 'none');

  // Numbers: the mock's order, nine without a production sensor; no score among them
  const tiles = () => p.ev(`[...${secOf('Numbers')}.querySelectorAll('.stats > .stat')].map((s) => ({ k: s.querySelector('.k').textContent.trim(), v: s.querySelector('b').textContent, title: s.getAttribute('title'), c2: s.classList.contains('c2'), info: !!s.querySelector('.k .icon-info') }))`);
  let ts = await tiles();
  assert.deepEqual(ts.map((x) => x.k), NUMBERS.slice(0, 9));
  for (const x of ts) assert.ok(x.c2, `${x.k} is .c2`);
  assert.equal(ts.find((x) => x.k === 'open questions').v, '3');
  assert.equal(ts.find((x) => x.k === 'workers active').v, '2/3');
  await p.ev(`window.__patchData.sensors = [{ name: 'web', kind: 'http', url: 'https://example.test', state: 'up', today: { events: 0, qualified: 0 }, fingerprints: 0 }]`);
  await soon(`${secOf('Numbers')}.querySelectorAll('.stats > .stat').length === 10`, 'ten tiles with a production sensor');
  ts = await tiles();
  assert.deepEqual(ts.map((x) => x.k), NUMBERS);
  assert.equal(ts[9].title, BUGS_TIP, 'bugs merged carries the hover');
  assert.ok(ts[9].info, 'and an info icon');
  assert.equal(ts[9].v, String(served.metrics.escaped_defects));
  assert.ok(!ts.some((x) => /score/i.test(x.k)), 'no score in Numbers');
  assert.equal((await row('Sensors')).r, '1 of 1 up');

  // Autonomy, unpatched: each tile reads exactly what /api/data serves at its path
  const auto = () => p.ev(`[...${secOf('Autonomy')}.querySelectorAll('.stats > .stat')].map((s) => ({ k: s.querySelector('.k').textContent.trim(), v: s.querySelector('b').textContent, title: s.getAttribute('title'), c3: s.classList.contains('c3'), info: !!s.querySelector('.k .icon-info'), svg: s.querySelector('svg.sparkline') ? { d: s.querySelector('svg.sparkline path').getAttribute('d'), aria: s.querySelector('svg.sparkline').getAttribute('aria-label'), n: s.querySelectorAll('svg.sparkline').length } : null }))`);
  let as = await auto();
  assert.deepEqual(as.map((x) => x.k), SCORES.map(([l]) => l));
  for (const x of as) assert.ok(x.c3, `${x.k} is .c3`);
  for (const [i, [label, at, place]] of SCORES.entries()) {
    const v = dig(dig(served, at), place);
    assert.equal(as[i].v, typeof v === 'number' ? `${Math.round(v)}%` : '–', `${label} reads ${at.join('.')}.${place.join('.')}: ${JSON.stringify(v)}`);
  }
  assert.equal(as[0].title, AUTONOMY_TIP, 'Autonomy Score carries the mean hover');
  assert.ok(as[0].info, 'and an info icon');
  // all four null: – and no line
  await p.ev(`Object.assign(window.__patchData, ${JSON.stringify(scorePatch([null, null, null, null]))})`);
  await soon(`[...${secOf('Autonomy')}.querySelectorAll('.stats > .stat b')].every((b) => b.textContent === '–') && !${secOf('Autonomy')}.querySelector('svg.sparkline')`, 'four dashes, no lines');
  // the four records in the data tickets' shapes, the served week records with their scores set: distinct weeks per field
  const scores = [70, 81, 62, 55].map((tw, f) => Array.from({ length: 12 }, (_, i) => (i === 11 ? tw : 20 + f * 10 + ((i * (f + 3)) % 17))));
  const rec = (f, xs) => {
    const s = dig(served, SCORES[f][1]) || {};
    const weeks = (s.weeks || Array.from({ length: 12 }, () => ({}))).map((w, i) => ({ ...w, score: xs[i] }));
    return f === 0 ? { this_week: xs[11], last_week: xs[10], weeks } : { ...s, score: { this_week: xs[11], last_week: xs[10] }, weeks };
  };
  await p.ev(`Object.assign(window.__patchData, ${JSON.stringify(scorePatch(scores.map((xs, f) => rec(f, xs))))})`);
  await soon(`[...${secOf('Autonomy')}.querySelectorAll('.stats > .stat b')].map((b) => b.textContent).join() === '70%,81%,62%,55%'`, 'each its own %');
  as = await auto();
  for (const [i, x] of as.entries()) {
    assert.ok(x.svg, `${x.k} has a line`);
    assert.equal(x.svg.n, 1);
    const want = await p.ev(`(() => { const d = document.createElement('div'); d.innerHTML = spark(${JSON.stringify(scores[i])}, ${JSON.stringify(x.k)}); return d.querySelector('path').getAttribute('d'); })()`);
    assert.equal(x.svg.d, want, `${x.k}'s line is spark of its own weeks`);
    assert.equal((x.svg.d.match(/M/g) || []).length, 1, 'one run of 12');
    assert.equal(x.svg.aria, `${x.k}, the last 12 weeks`);
  }
  // weeks 3–8 null: the % and two runs at their own weeks' x, not spread, not bridged
  const gap = scores[2].map((x, i) => (i >= 3 && i <= 8 ? null : x));
  await p.ev(`window.__patchData.efficiency = ${JSON.stringify(rec(2, gap))}`);
  await soon(`(() => { const s = ${secOf('Autonomy')}.querySelectorAll('.stats > .stat')[2]; return s.querySelector('b').textContent === '62%' && (s.querySelector('svg.sparkline path')?.getAttribute('d').match(/M/g) || []).length === 2; })()`, 'the gap breaks the line');
  const runs = (await auto())[2].svg.d.split('M').filter(Boolean).map((r) => r.split('L').map((pt) => +pt.split(',')[0]));
  const X = (i) => +(1 + (i * 78) / 11).toFixed(1);
  assert.deepEqual([...new Set(runs[0])], [0, 1, 2].map(X), 'the first run at weeks 0–2');
  assert.deepEqual([...new Set(runs[1])], [9, 10, 11].map(X), 'the second at weeks 9–11');
  // one scored week: the %, no line
  const one = Array.from({ length: 12 }, (_, i) => (i === 11 ? 55 : null));
  await p.ev(`window.__patchData.orientation = ${JSON.stringify(rec(3, one))}`);
  await soon(`(() => { const s = ${secOf('Autonomy')}.querySelectorAll('.stats > .stat')[3]; return s.querySelector('b').textContent === '55%' && !s.querySelector('svg.sparkline'); })()`, 'one scored week: no line');
  // only autonomy.decisions: Trust shows its %, the others –
  await p.ev(`Object.assign(window.__patchData, ${JSON.stringify(scorePatch([null, rec(1, scores[1]), null, null]))})`);
  await soon(`[...${secOf('Autonomy')}.querySelectorAll('.stats > .stat b')].map((b) => b.textContent).join() === '–,81%,–,–'`, 'only Trust');

  // Goals: every active goal in priority order, the step bar Goals' cards draw, outlined when blocked
  const grows = await p.ev(`[...${secOf('Goals')}.querySelectorAll('a.ov-goal')].map((a) => ({ id: a.dataset.goal, href: a.getAttribute('href'), c6: a.classList.contains('c6'), steps: a.querySelector('ol.steps')?.outerHTML ?? null, bw: getComputedStyle(a).borderTopWidth, bc: getComputedStyle(a).borderTopColor, h: a.offsetHeight, top: a.offsetTop, cls: [...a.classList] }))`);
  assert.deepEqual(grows.map((g) => g.id), ['g1', 'g2', 'g3', 'g6', 'g0'].map((k) => ids[k]));
  // each row's state badge carries its full label as its title (the ellipsis can cut it at 720px and below)
  const rowBadges = await p.ev(`[...${secOf('Goals')}.querySelectorAll('a.ov-goal > .rowline > .badge')].map((b) => [b.title, b.textContent])`);
  assert.equal(rowBadges.length, 5, 'a badge on each row');
  for (const [title, text] of rowBadges) assert.ok(text && title === text, `the row badge's title is its full label: ${JSON.stringify([title, text])}`);
  for (const g of grows) {
    assert.ok(g.c6, 'a row is .c6');
    assert.equal(g.href, `#goal/${encodeURIComponent(g.id)}`);
    assert.equal(g.bw, '1px', 'a 1px border');
    assert.equal(g.steps, await p.ev(`document.querySelector('#goals .card.goal[data-subject="goal:${g.id}"] ol.steps').outerHTML`), 'the same step bar as Goals\' card');
  }
  const probe = (css) => p.ev(`(() => { const e = document.createElement('div'); e.style.cssText = 'border:1px solid ' + ${JSON.stringify(css)}; document.body.append(e); const c = getComputedStyle(e).borderTopColor; e.remove(); return c; })()`);
  const by = (k) => grows.find((g) => g.id === ids[k]);
  assert.equal(by('g3').bc, await probe('var(--line)'), 'an unblocked row is --line');
  assert.equal(by('g1').bc, await probe('color-mix(in srgb, var(--red) 45%, var(--line))'), 'fully blocked: the muted red');
  assert.equal(by('g2').bc, await probe('color-mix(in srgb, var(--amber) 55%, var(--line))'), 'partly blocked: the muted amber');
  assert.notEqual(by('g1').bc, by('g3').bc);
  assert.ok(by('g1').cls.includes('blk-full') && by('g2').cls.includes('blk-partial'));
  const gr = new Map();
  for (const g of grows) gr.set(g.top, [...(gr.get(g.top) || []), g]);
  for (const r of gr.values()) if (r.length === 2) assert.equal(r[0].h, r[1].h, 'rows side by side are the same height');
  assert.equal([...gr.values()].filter((r) => r.length === 2).length, 2, 'two across');

  // Needs you: the open questions in /api/data's order (P14: three), the Next chip on the first only
  const qs = await p.ev(`[...${secOf('Needs you')}.querySelectorAll('.rowline')].map((r) => ({ href: r.getAttribute('href'), chip: r.querySelectorAll('.chip-next').length, t: r.querySelector('.t').textContent }))`);
  const order = await p.ev('DATA.questions.map((q) => q.id)');
  assert.equal(order.length, 3);
  assert.deepEqual(qs.map((q) => q.href), order.map((id) => `#q/${encodeURIComponent(id)}`));
  assert.deepEqual(qs.map((q) => q.chip), [1, 0, 0]);
  assert.equal(await p.ev(`${OV}.querySelectorAll('.chip-next').length`), 1, 'one Next chip on Overview');
  assert.equal(await p.ev('NEXT_ID()'), order[0]);
  // in the whole document, two: this row's and the Inbox tab's card for NEXT_ID() (drawn while the tab is shut)
  assert.deepEqual(await p.ev(`[...document.querySelectorAll('.chip-next')].map((c) => c.closest('#overview .rowline') ? 'row' : c.closest('#th-inbox .qcard')?.dataset.qcard ?? 'elsewhere')`), ['row', order[0]], 'two Next chips in the document');
  assert.equal(await p.ev(`${OV}.querySelector('.chip-next').textContent`), 'Next');

  // Commit history: no caption, the section's body wide, a column a week (12 for hello's 84 days)
  const mo = await p.ev(`(() => { const s = ${secOf('Commit history')}, b = s.querySelector('.lbl').nextElementSibling, m = b.querySelector('.mosaic'); return m ? { cols: getComputedStyle(m).gridTemplateColumns.split(' ').length, rows: getComputedStyle(m).gridTemplateRows.split(' ').length, cells: m.children.length, w: m.getBoundingClientRect().width, bw: b.getBoundingClientRect().width, kids: b.children.length, text: b.textContent.trim() } : null; })()`);
  assert.ok(mo, 'a mosaic');
  assert.deepEqual([mo.cols, mo.rows, mo.cells], [12, 7, 84]);
  assert.ok(Math.abs(mo.w - mo.bw) < 1, `the body's width: ${mo.w} of ${mo.bw}`);
  assert.equal(mo.kids, 1, 'nothing but the mosaic');
  assert.equal(mo.text, '', 'no caption');

  // at 390px the tiles, the Autonomy row and the goal rows reflow; nothing sticks out
  await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await soon(`window.innerWidth === 390`, '390px');
  await new Promise((r) => setTimeout(r, 400));
  const over = await p.ev(`(() => { const out = []; const root = ${OV}.getBoundingClientRect(); for (const e of ${OV}.querySelectorAll('.stat, .ov-goal, .rowline, .mosaic, .sec, .ov-head')) { const r = e.getBoundingClientRect(); if (r.right > root.right + 0.5 || r.left < root.left - 0.5) out.push(e.className + ' ' + r.left + '..' + r.right); if (e.scrollWidth > e.clientWidth + 1 && !e.matches('.rowline')) out.push('scrolls: ' + e.className); } return { out, page: document.documentElement.scrollWidth }; })()`);
  assert.deepEqual(over.out, [], 'nothing wider than the page');
  assert.ok(over.page <= 390, `no sideways scroll: ${over.page}`);
});

// Stuck work (dashboard-data's stuck_work): a section between Goals and Needs you, only when there is some,
// its words as text, whole at phone width
test('overview: the Stuck work section, with items and without, escaped, its rows wrapped whole', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-overview-stuck-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env } = goalsFixture(base, 'overview-stuck');
  const { p, soon, go } = await openOn(later, root, env, { init: { data: DATA_PATCH(), hello: { pulse: pulseFixture() } } });
  await go('#overview');
  const secs = "[...document.querySelectorAll('#overview .sec')]";
  const labels = () => p.ev(`${secs}.map((s) => s.querySelector('.lbl').textContent)`);
  const sec = `${secs}.find((s) => s.querySelector('.lbl').textContent === 'Stuck work')`;
  await soon(`${secs}.length > 0`, 'the sections');
  assert.ok(!(await labels()).includes('Stuck work'), 'no stuck_work: no section');
  const item = (o) => ({ subject: 'ticket:x-1', title: 'Post the new secret', words: 'Its hold date passed', holder: 'supervisor', whose: "the supervisor's", since: '2026-01-01T00:00:00.000Z', waited: '3 d', root: '', ...o });
  const evil = '<img src=x onerror="window.__xss=1"> & <b>bold</b>';
  const root2 = 'waits for "Rotate the key that signs every release" to merge, behind "Issue the vendor key": the supervisor\'s move, start a worker';
  const items = [item({ root: root2 }), item({ title: evil, words: evil, root: evil, whose: evil, waited: evil })];
  await p.ev(`window.__patchData.stuck_work = ${JSON.stringify(items)}; void 0`);
  await soon(`!!(${sec})`, 'the section once there is stuck work');
  const ls = await labels();
  assert.equal(ls.indexOf('Stuck work'), ls.indexOf('Goals') + 1, 'after Goals');
  assert.equal(ls.indexOf('Needs you'), ls.indexOf('Stuck work') + 1, 'before Needs you');
  const rows = await p.ev(`[...(${sec}).querySelectorAll('.rowline')].map((r) => [r.querySelector('.t').textContent, r.querySelector('.r').textContent])`);
  assert.deepEqual(rows, [[`Post the new secret: Its hold date passed; ${root2}`, "the supervisor's move · 3 d"], [`${evil}: ${evil}; ${evil}`, `${evil} move · ${evil}`]]);
  assert.equal(await p.ev(`(${sec}).querySelectorAll('img, b, a, button, input').length`), 0, 'words only: nothing parsed as markup, nothing to press');
  assert.equal(await p.ev('window.__xss ?? null'), null, 'and nothing ran');
  // at phone width the first row's words wrap: none cut, none hidden
  await p.ev(`window.__patchData.stuck_work = ${JSON.stringify(items.slice(0, 1))}; void 0`);
  await soon(`(${sec})?.querySelectorAll('.rowline').length === 1`, 'one row');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await soon('window.innerWidth === 390', '390px');
  const fit = await p.ev(`(() => { const e = (${sec}).querySelector('.t'), c = getComputedStyle(e); return { cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1, ws: c.whiteSpace, lines: Math.round(e.getBoundingClientRect().height / (parseFloat(c.lineHeight) || 16)), page: document.documentElement.scrollWidth }; })()`);
  assert.equal(fit.cut, false, `the words are whole: ${JSON.stringify(fit)}`);
  assert.equal(fit.ws, 'normal');
  assert.ok(fit.lines > 1, `on several lines: ${JSON.stringify(fit)}`);
  assert.ok(fit.page <= 390, `no sideways scroll: ${fit.page}`);
  await p.ev('delete window.__patchData.stuck_work; void 0');
  await soon(`!(${sec})`, 'gone once nothing is stuck');
});
