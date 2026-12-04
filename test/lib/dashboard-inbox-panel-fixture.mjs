import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { PORTS, bareProject, dashboardOnFreePort, inboxFixture } from './kit.mjs';
import { cleanup, openChrome } from './chrome.mjs';

// The helpers test/dashboard-inbox-panel.test.mjs and its split files share, moved verbatim from test/dashboard-inbox-panel.test.mjs
// (kit-225).

// A wait on a condition in the page: an evaluation that throws is "not yet"; timed out, it says where
// the tab is, the last error and what the server said last.
export const soonIn = (p, ms = 30000, server = null) => async (expr, what) => {
  const end = Date.now() + ms;
  for (;;) {
    let v, err = null;
    try { v = await p.ev(expr); } catch (e) { err = e; }
    if (v) return v;
    if (Date.now() > end) {
      const at = await p.ev('[location.href, document.title, document.readyState]').catch((e) => e.message);
      assert.fail(`timed out: ${what}; the tab is at ${JSON.stringify(at)}${err ? `; last: ${err.message}` : ''}${server ? `; the server said, last: ${JSON.stringify(String(server()).slice(-600))}` : ''}`);
    }
    await new Promise((r) => setTimeout(r, 50));
  }
};

// The terminal's waiting prompt, faked in the browser (no tmux): a numbered menu as /api/threads gives
// one (supervisor.question), its words, options and hint the test's. A later case passes another hint.
export const paneMenu = ({ hint = 'Enter to confirm · Esc to cancel', digest = 'a1'.repeat(20), token = 'b2'.repeat(32) } = {}) => ({
  kind: 'menu', digest, question: 'Claude wants to edit checkout.js. Do you want to proceed?', options: [{ n: 1, label: 'Yes' }, { n: 2, label: 'No' }], selected: 1, hint, first: 'Claude wants to edit checkout.js', token,
});

// The page's script before anything of its own: the 10 s poll every 300 ms; every /api/threads answer
// carries window.__pane as the supervisor's question (none when null), its pane up; a POST to
// /api/pane-answer, while window.__paneReply is set, is kept in window.__paneAnswers and answered with
// it (status, body) rather than sent. A test changes either in the page.
export const paneInit = (q) => `(() => {
  const si = window.setInterval;
  window.setInterval = (f, ms, ...a) => si(f, ms === 10000 ? 300 : ms, ...a);
  window.__pane = ${JSON.stringify(q)};
  window.__paneReply = null;
  window.__paneAnswers = [];
  const real = window.fetch;
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const method = String(o?.method || 'GET').toUpperCase();
    if (method === 'POST' && url.startsWith('/api/pane-answer') && window.__paneReply) {
      window.__paneAnswers.push(JSON.parse(o.body));
      const { status = 200, body = {} } = window.__paneReply;
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }
    const r = await real(u, o);
    if (method !== 'GET' || !r.ok || !url.startsWith('/api/threads') || (!window.__pane && !window.__prompts)) return r;
    const j = await r.json();
    return new Response(JSON.stringify({ ...j, supervisor: { ...(j.supervisor || {}), pane: true, question: window.__pane, ...(window.__prompts ? { prompts: window.__prompts } : {}) } }), { status: r.status, statusText: r.statusText, headers: r.headers });
  };
})()`;

// The fixture's project, its dashboard and a Chrome tab on it at 1440x900; HOME and ports its own,
// DEVTEAM_* removed (DEVTEAM_BOX stays as lib/kit.mjs sets it: the kit under test sees no box).
export async function open(t, hash) {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-dash-inbox-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const { root, fx } = inboxWorld(base, env);
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  const size = (width, height) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await size(1440, 900);
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: paneInit(paneMenu()) });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
  const soon = soonIn(p, 30000, () => dash.out());
  // A step a redraw can undo: with the poll at 300 ms, each read inside the dashboard's 3 s reuse is
  // answered at once (kit-633), so the page redraws its cards every 300 ms, which closes an open ⋯ menu
  // or swaps the card under a Shift+click. The step runs again while its state doesn't hold, at most
  // `tries` times, so a step that never works still fails.
  const again = async (step, holds, what, tries = 5) => {
    for (let i = 1; ; i++) {
      await step();
      try { return await soonIn(p, 5000)(holds, what); } catch (e) { if (i >= tries) throw new Error(`${e.message} (${tries} tries)`); }
    }
  };
  await soon('typeof DATA === "object" && DATA !== null && TL.have > 0', 'the page and its threads read');
  // a reload: the old document marked, then a new one (without the mark) with its data and threads read
  const reload = async () => {
    await p.ev('window.__old = true; void 0');
    await p.send('Page.reload');
    await soon('!window.__old && typeof DATA === "object" && DATA !== null && TL.have > 0', 'the page reloaded and read');
  };
  return { p, soon, again, size, reload, fx, root, env, port, dash, chrome, later };
}

export const IS_OPEN = "document.body.classList.contains('threads-open')";

export const AT_REST = `(${IS_OPEN} && getComputedStyle(document.getElementById('threads')).transform === 'none')`;

// shown: a box, not display:none or visibility:hidden, and not hidden
export const SEEN = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || e.hidden) return false; const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden' && e.getClientRects().length > 0; })()`;

export const TAB = (id) => `document.querySelector('#th-tabs [role="tab"][data-tab="${id}"]')`;

// kit-712 (dashboard-shell@4): Threads is a button of the Inbox filter (#th-pane .seg), under the Inbox tab; it
// writes th=threads. The tests reach it as the owner does: the Inbox tab (if not shown), then the filter's button.
export const THF = (f) => `#th-pane .seg [data-thf="${f}"]`;

export async function pickThreads(p, soon) {
  if (!await p.ev(`${TAB('inbox')}?.getAttribute('aria-selected') === 'true'`)) await p.click('#th-tabs [role="tab"][data-tab="inbox"]');
  await soon(`!!document.querySelector('${THF('threads')}')`, 'the Inbox filter');
  await p.click(THF('threads'));
}

// kit-713: a card of the feed is hidden until its row is pressed. Opens it: Back from another card first, then the row
// (under the filter in force), then waits for the card to show. A card already shown is left as it is.
// Back, once for each thing the pane holds open (a thread over its question's card is two), until the pane shows the filter
export async function backToFeed(p) {
  for (let i = 0; i < 3 && await p.ev("!!document.querySelector('#th-pane [data-tl-back]')"); i++) {
    await p.click('#th-pane [data-tl-back]');
    await p.ev(FRAMES);
  }
}

export const CARD_SHOWN = (el) => `(() => { const c = document.getElementById('${el}'); return !!c && !c.hidden && c.getClientRects().length > 0; })()`;

export async function showCard(p, soon, key, el) {
  if (await p.ev(CARD_SHOWN(el))) return;
  await backToFeed(p);
  await soon("!document.getElementById('tl-list').hidden", 'Back to the feed');
  const row = `#tl-list [data-feed="${key}"]`;
  await soon(`!!document.querySelector('${row}')`, `the row ${key}`);
  await p.ev(`document.querySelector('${row}').scrollIntoView({ block: 'center' }); void 0`);
  await p.click(row);
  await soon(CARD_SHOWN(el), `${key}: its card shown`);
}

// the filter's button, from an open card (Back first)
export async function toFilter(p, soon, f) {
  await backToFeed(p);
  await soon(`!!document.querySelector('${THF(f)}')`, `the filter's ${f}`);
  await p.click(THF(f));
  await soon(`document.querySelector('${THF(f)}')?.getAttribute('aria-pressed') === 'true'`, `the filter on ${f}`);
}

export const FRAMES = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';

// a box steady between two reads (no slide or scroll moving it)
export const STEADY = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = (window.__steady ||= {})[${JSON.stringify(sel)}]; window.__steady[${JSON.stringify(sel)}] = k; return was === k; })()`;

// a peek in the address (kit-268): the page's head with p, the peek's own head, last. PEEK_ON: the page the head names
// is page and its p starts with p
export const PEEK_ON = (page, p) => `(() => { const h = parseHead(location.hash, SHELL_ROUTES); return h.page === ${JSON.stringify(page)} && (h.state?.p ?? '').startsWith(${JSON.stringify(p)}); })()`;

export const ON_PAGE = (id) => `!!document.querySelector('main.page > section[data-page="${id}"]')?.classList.contains('on')`;

// A click on a peek's #inbox link whose wait times out says where it landed: what is at the click's point, the
// link's box, the peek's state and the page's hash, then and at each pointer event (its target, the link's box,
// whether the link is still the node armed on, whether the page prevented it). It reads only: the click is
// p.click's one press, and the wait is the caller's. Arming brings the link into view as p.click does, and its
// times (ms) count from arming, one round trip before the press; at most 200 events and 200 redraws are kept.
// The last event's point is the click's; with none, the middle of the link as armed.
export const armClick = (sel) => `(() => {
  const say = (e) => !e ? 'nothing' : e === document ? 'document' : e === window ? 'window' : \`\${e.tagName.toLowerCase()}\${e.id ? '#' + e.id : ''}\${[...e.classList].map((c) => '.' + c).join('')}\${e.getAttribute('href') ? \`[href="\${e.getAttribute('href')}"]\` : ''} "\${(e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40)}"\`;
  const link = () => document.querySelector(${JSON.stringify(sel)});
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
  const d = document.getElementById('drawer');
  link()?.scrollIntoView({ block: 'center' });
  const armed = link(), armedBox = box(armed), t0 = performance.now(), events = [], redraws = [];
  const ms = () => Math.round(performance.now() - t0);
  const look = (e) => { const ev = { type: e.type, ms: ms(), x: e.clientX, y: e.clientY, target: say(e.target), link: box(link()), same: link() === armed }; if (events.length < 200) events.push(ev); setTimeout(() => { ev.prevented = e.defaultPrevented; }, 0); };
  const types = ['mousemove', 'mousedown', 'mouseup', 'click'];
  for (const k of types) addEventListener(k, look, true);
  const seen = new MutationObserver(() => redraws.length < 200 && redraws.push({ ms: ms(), link: box(link()), same: link() === armed }));
  seen.observe(document.getElementById('drawer-body'), { childList: true, subtree: true });
  window.__click = {
    stop() { for (const k of types) removeEventListener(k, look, true); seen.disconnect(); delete window.__click; },
    said() {
      const last = events[events.length - 1];
      const [x, y] = last ? [last.x, last.y] : armedBox ? [armedBox[0] + armedBox[2] / 2, armedBox[1] + armedBox[3] / 2] : [0, 0];
      return { point: [x, y], from: last ? last.type : 'no pointer event reached the page; the link as it was', at: say(document.elementFromPoint(x, y)), link: { box: box(link()), armed: armedBox, same: link() === armed },
        peek: { kind: DRAWER.kind, id: DRAWER.id, hidden: d.hidden, open: document.body.classList.contains('peek-open'), transform: getComputedStyle(d).transform, box: box(d) },
        hash: location.hash, page: history.state?.page ?? null, panel: { th: TH.th, open: document.body.classList.contains('threads-open') }, events, redraws };
    },
  };
})()`;

// firstLine: pressed in the middle of its first line box, for an inline link that wraps (its box's middle can be text
// beside it, kit-713: the lesson card's evidence link at 390)
export const clickSaying = async (p, sel, wait, { firstLine = false } = {}) => {
  await p.ev(armClick(sel));
  try {
    if (firstLine) {
      const at = await p.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const r = e.getClientRects()[0]; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await p.clickAt(at.x, at.y);
    } else await p.click(sel);
    await wait();
  } catch (e) {
    const said = await p.ev('window.__click.said()').catch((x) => `not read: ${x.message}`);
    e.message += `; the click: ${JSON.stringify(said)}`;
    throw e;
  } finally { await p.ev('window.__click?.stop()').catch(() => {}); }
};

// inboxFixture's project, built once per test file and copied into each test's own folder (kit-225, ruling
// a-20261124-015741409-supervisor): its 23 CLI calls take 5 to 20 s, a copy tens of milliseconds. The copy
// is the whole built folder (its HOME and the project in it) but the hub's registry entries
// (.devteam/repos-*), the one place the built folder's absolute path is written: the dashboard started on
// the copy registers itself. Each caller gets its own copy of the fixture's ids.
let built = null;
function inboxWorld(base, env) {
  if (!built) {
    const from = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-dash-inbox-built-'));
    process.once('exit', () => fs.rmSync(from, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
    const root = bareProject(from, 'inbox');
    const fx = inboxFixture(root, { ...env, HOME: from, CLAUDE_CONFIG_DIR: path.join(from, 'claude'), CODEX_HOME: path.join(from, 'codex') });
    built = { from, root: path.relative(from, root), fx };
  }
  fs.cpSync(built.from, base, { recursive: true, verbatimSymlinks: true });
  const reg = path.join(base, '.devteam');
  for (const d of fs.existsSync(reg) ? fs.readdirSync(reg) : []) if (d.startsWith('repos-')) fs.rmSync(path.join(reg, d), { recursive: true, force: true });
  return { root: path.join(base, built.root), fx: structuredClone(built.fx) };
}
