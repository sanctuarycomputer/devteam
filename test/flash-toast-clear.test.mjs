// A toast never covers a control (kit-1589, flash@2, test/contracts/flash.md § 3): it times out under a pointer that
// rests where it is drawn, waits only for a pointer moved onto it, and sits clear of a thread card's controls. Each in
// headless Chrome with motion on, on one scratch dashboard, with real mouse moves and presses.
// Ports: +23/+24 (pinned, as flash-holds-still's)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-page.mjs';

const J = JSON.stringify;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const CHIP = '#toasts .toast:not(.out)';
const SEND = '#tl-card [data-tl-send]';
// two frames drawn: what the page places each frame is in place
const FRAMES = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';
// page code: what a press at the middle of Send meets, the toast up or not, and the card's shown controls the chip's box is over
const AT = `(() => {
  const chip = document.querySelector(${J(CHIP)}), send = document.querySelector(${J(SEND)}), card = document.getElementById('tl-card');
  const box = (e) => e.getBoundingClientRect();
  const s = box(send), hit = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2), c = chip && box(chip);
  // a control as the owner sees it: shown, and cut to the card and its scrolling turns
  const cut = (e) => { if (!e.checkVisibility({ visibilityProperty: true })) return null; const r = box(e); let [l, rt, tp, bt] = [r.left, r.right, r.top, r.bottom]; for (const a of [e.closest('.tl-turns'), card].filter(Boolean)) { const k = box(a); l = Math.max(l, k.left); rt = Math.min(rt, k.right); tp = Math.max(tp, k.top); bt = Math.min(bt, k.bottom); } return l < rt && tp < bt ? { left: l, right: rt, top: tp, bottom: bt } : null; };
  const over = !c ? [] : [...card.querySelectorAll('button, a[href], input, textarea, select, summary')].filter((e) => { const r = cut(e); return r && r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top; }).map((e) => e.id || Object.keys(e.dataset)[0] || e.className);
  // foot: Send lies across the toast's own band (24 to 54 px up), so a toast left there would cover it
  return { foot: s.bottom > innerHeight - 54 && s.top < innerHeight - 24, toast: !!chip, send: !!hit && send.contains(hit), hit: hit ? hit.id || hit.className || hit.tagName : null, over, bottom: c ? Math.round(innerHeight - c.bottom) : null };
})()`;

test('T5: where a toast sits among controls: its own place, the lowest free place above, or its own place when none is free', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const src = fs.readFileSync(path.join(here, '..', 'apps/dashboard/lib-dist/shared/flash/flash.js'), 'utf8').replace(/^export /gm, '');
  const js = src.slice(src.indexOf('/* devteam-flash-js start */'), src.indexOf('/* devteam-flash-js end */'));
  const bottom = vm.runInContext(`${js}; toastBottom`, vm.createContext({}));
  // a window 800 tall; a toast 30 tall from x 560 to 720, its place 24 up: y 746 to 776
  const box = { left: 560, right: 720, height: 30 };
  const r = (left, right, top, bot) => ({ left, right, top, bottom: bot });
  assert.equal(bottom(24, box, [], 800), 24, 'nothing there');
  assert.equal(bottom(24, box, [r(0, 560, 740, 780), r(720, 900, 740, 780)], 800), 24, 'controls beside it');
  assert.equal(bottom(24, box, [r(600, 700, 700, 738)], 800), 24, 'a control 8 px above it');
  assert.equal(bottom(24, box, [r(600, 700, 750, 778)], 800), 58, '8 px above the control under it');
  assert.equal(bottom(24, box, [r(600, 700, 750, 778), r(560, 600, 710, 740)], 800), 98, 'above a second one its new place would cover');
  assert.equal(bottom(24, box, [r(600, 700, 750, 778), r(560, 600, 660, 704)], 800), 58, 'in a gap with room between two');
  assert.equal(bottom(24, box, [r(0, 800, 30, 790)], 800), 24, 'no place free: its own');
  assert.equal(bottom(700, box, [r(600, 700, 30, 95)], 800, 24), 24, 'none free above a lifted one: from its own place again');
});

test('a toast never covers a control (kit-1589)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-toast-clear-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 23), DEVTEAM_PORT_BASE: String(PORTS + 24), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'toast-clear');
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim().split('\n')[0].trim();
  };
  const T = /\bt-[A-Za-z0-9_-]+/.exec(dt(['thread', 'new', 'Hello there', '--title', 'A talk'], null))?.[0] ?? '';
  dt(['thread', 'reply', T, 'Hello back.']);
  assert.match(T, /^[A-Za-z0-9_-]+$/, 'an id fits in a selector as is');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  const soon = soonIn(p, 20000, () => dash.out());
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#settings` });
  await soon(`document.readyState === 'complete' && !!DATA`, 'the page');

  const press = async (sel) => {
    await p.ev('window.__at = null; true');
    await soon(`(() => { const b = document.querySelector(${J(sel)}); if (!b || b.disabled) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const at = [r.left, r.top].join(); const still = window.__at === at; window.__at = at; return still && !!e && b.contains(e); })()`, `${sel} ready to press`);
    await p.click(sel);
  };
  const none = () => p.ev("(() => { const q = toastState(); while (q.current()) q.leave(); return true; })()").then(() => soon("!document.querySelector('#toasts .toast')", 'no toast'));
  // when the toast showing was raised and when it left, by the page's clock
  await p.ev("toastState().on(() => { if (!toastState().current()) window.__left = performance.now(); }); true");
  const raise = (words) => p.ev(`(window.__left = 0, window.__up = performance.now(), toast(${J(words)}))`);
  const chipHit = "(() => { const c = document.querySelector('#toasts .toast'); if (!c) return false; const e = document.elementFromPoint(640, 761); return !!e && c.contains(e); })()";

  await t.test('T1: drawn under a pointer that does not move, a toast goes after its 4 s', async () => {
    await none();
    await p.move(600, 500);
    await p.move(640, 761);
    await raise('Saved under the pointer');
    await soon(chipHit, 'the toast under the pointer');
    const up = await soon('window.__left && window.__left - window.__up', 'the toast gone, the pointer never moved');
    assert.ok(up >= 3990, `it stayed its 4 s: ${up}`);
  });

  await t.test('T2: a toast the pointer moved onto waits while the pointer rests on it, and goes once it leaves', async () => {
    await none();
    // moved onto it while it is up (again, where a loaded box took longer than its 4 s)
    for (let i = 0; i < 5; i++) {
      await p.move(600, 500);
      await raise('Saved beside the pointer');
      await soon(chipHit, 'the toast up');
      await p.move(640, 761);
      if (await p.ev('window.__left === 0')) break;
    }
    await wait(6000);
    assert.equal(await p.ev('toastState().current()?.text ?? null'), 'Saved beside the pointer', 'it waits past its 4 s');
    await p.move(600, 500);
    await soon('window.__left > 0', 'gone once the pointer left');
  });

  // a new thread's card beside a Shift+click, its Send over the window's bottom centre
  const card = async () => {
    await p.clickAt(330, 700, 8);
    await soon(`!document.getElementById('tl-card').hidden && !TL.open && !!document.querySelector(${J(SEND)})`, "a new thread's card");
  };

  await t.test("T3: after Resolve, 'Thread resolved · Undo' is clear of the open card's controls, and Send is pressable", async () => {
    await none();
    await p.ev(`void (location.hash = ${J(`#settings?th=threads&t=${T}`)})`);
    await soon(`TL.open === ${J(T)} && !!document.querySelector('#tl-card [data-tl-resolve]')`, 'the thread open');
    await press('#tl-card [data-tl-resolve]');
    await p.ev(`(() => { const f = document.getElementById('tl-outcome'); f.value = 'Talked it through'; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await press('#tl-card [data-tl-resolve-go]');
    await soon("toastState().current()?.text === 'Thread resolved'", "Resolve's toast");
    // the same toast kept up while the card opens: its clock starts again each 500 ms (a loaded box is slower than 4 s)
    await p.ev("window.__keep = setInterval(() => { const c = toastState().current(); if (c) toast(c.text, { undo: c.undo }); }, 500); true");
    await p.ev("thGo({ th: null, t: null }); true");
    await soon("!document.querySelector('.shell.threads-open')", 'the panel closed');
    await card();
    // read once the toast has come in: each restart draws it again, and its slide starts below Send
    await p.ev('clearInterval(window.__keep); true');
    const at = await p.ev(`(async () => {
      const c = toastState().current();
      if (c) toast(c.text, { undo: c.undo });
      await ${FRAMES};
      await Promise.all((document.querySelector(${J(CHIP)})?.getAnimations() ?? []).map((a) => a.finished.catch(() => {})));
      await ${FRAMES};
      return ${AT};
    })()`);
    assert.equal(at.foot, true, `setup: Send lies where the toast would sit: ${J(at)}`);
    assert.equal(at.toast, true, `the toast is up: ${J(at)}`);
    assert.equal(at.send, true, `a press at Send meets Send: ${J(at)}`);
    assert.deepEqual(at.over, [], `it is over none of the card's controls: ${J(at)}`);
    await none();
  });

  await t.test("T4: coming and going, it crosses none of a thread card's controls", async () => {
    await none();
    const out = await p.ev(`new Promise((done) => {
      const card = document.getElementById('tl-card'), box = (e) => e.getBoundingClientRect();
      const controls = [...card.querySelectorAll('button, a[href], input, textarea, select, summary')].filter((e) => box(e).width > 0);
      const seen = [];
      let leave = 0, had = false, n = 0;
      toast('Thread resolved', { undo: { run: () => {} } });
      const f = () => {
        n++;
        const up = document.querySelector('#toasts .toast'), t = performance.now();
        had ||= !!up;
        if (up) { const c = box(up); for (const e of controls) { const r = box(e); if (r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top) seen.push([n, leave ? 'leaving' : 'up', e.id || Object.keys(e.dataset)[0]]); } }
        if (up && !leave && up.getAnimations().every((a) => a.playState === 'finished')) { leave = t; toastState().leave(); }
        if (had && !up) return done({ seen: seen.slice(0, 6), n });
        requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    })`);
    assert.ok(out.n >= 4, `frames: ${J(out)}`);
    assert.deepEqual(out.seen, [], `no frame had the toast over a control: ${J(out)}`);
  });

  await t.test('T6: the toast after a lifted one is at the foot again once the card has closed', async () => {
    await none();
    const out = await p.ev(`(async () => {
      const foot = () => Math.round(innerHeight - document.getElementById('toasts').getBoundingClientRect().bottom);
      const words = () => document.querySelector(${J(CHIP)})?.textContent ?? null;
      toast('The first'); toast('The second');
      await ${FRAMES};
      const first = [words(), foot()];
      document.querySelector('#tl-card [data-tl-close]').click();
      toastState().leave();
      for (let i = 0; i < 600 && words() !== 'The second'; i++) await new Promise((r) => requestAnimationFrame(r));
      return { first, second: [words(), foot()], card: !document.getElementById('tl-card').hidden };
    })()`);
    assert.equal(out.first[0], 'The first', J(out));
    assert.ok(out.first[1] > 24, `the first is lifted: ${J(out)}`);
    assert.equal(out.card, false, 'the card closed');
    assert.deepEqual(out.second, ['The second', 24], `the second is at the foot: ${J(out)}`);
  });

  // the toast read once it has come in, the card open beside it
  const settled = `(async () => { await ${FRAMES}; await Promise.all((document.querySelector(${J(CHIP)})?.getAnimations() ?? []).map((a) => a.finished.catch(() => {}))); await ${FRAMES}; return ${AT}; })()`;
  const closeCard = () => p.ev("(() => { document.querySelector('#tl-card [data-tl-close]')?.click(); return true; })()").then(() => soon("document.getElementById('tl-card').hidden", 'the card closed'));

  await t.test('T7: a card opened under a toast already up lifts it clear of Send', async () => {
    await none();
    await closeCard();
    // held by the queue (not by a pointer) while the card opens: a loaded box can be slower than 4 s
    await p.ev("(toast('Saved', { undo: { run: () => {} } }), toastState().hover(true), true)");
    await soon(`!!document.querySelector(${J(CHIP)})`, 'the toast up');
    await card();
    const at = await p.ev(settled);
    await p.ev('toastState().hover(false); true');
    assert.equal(at.foot, true, `setup: Send lies where the toast would sit: ${J(at)}`);
    assert.equal(at.toast, true, `the toast is up: ${J(at)}`);
    assert.equal(at.send, true, `a press at Send meets Send: ${J(at)}`);
    assert.deepEqual(at.over, [], `it is over none of the card's controls: ${J(at)}`);
    await none();
  });

  await t.test('T8: a toast on its way out takes no press', async () => {
    await none();
    await closeCard();
    const out = await p.ev(`(async () => {
      toast('Going');
      await ${FRAMES};
      await Promise.all(document.querySelector(${J(CHIP)}).getAnimations().map((a) => a.finished.catch(() => {})));
      const c = document.querySelector(${J(CHIP)}).getBoundingClientRect(), x = c.left + c.width / 2, y = c.top + c.height / 2;
      const before = !!document.elementFromPoint(x, y)?.closest('#toasts');
      toastState().leave();
      await ${FRAMES};
      const leaving = !!document.querySelector('#toasts .toast.out');
      return { before, leaving, after: !!document.elementFromPoint(x, y)?.closest('#toasts') };
    })()`);
    assert.deepEqual(out, { before: true, leaving: true, after: false }, `while it leaves, a press there meets the page: ${J(out)}`);
  });

  await t.test("T9: beside a long thread scrolled to its end, the links scrolled away don't count: Send is pressable", async () => {
    await none();
    await closeCard();
    await card();
    await p.ev(`(() => { const f = document.getElementById('tl-c-text'); f.value = 'What is open?'; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    // sent with no scroll: the card hangs from the page, and a scroll would move Send from over the toast's own place
    await p.ev(`(document.querySelector(${J(SEND)}).click(), true)`);
    await soon('TL.open && /^t-/.test(TL.open)', 'the thread started');
    const id = await p.ev('TL.open');
    dt(['thread', 'reply', id, 'Open now:\n' + Array.from({ length: 32 }, (_, i) => `- Merged into the main: sanctuarycomputer/devteam#${1000 + i}`).join('\n')]);
    await soon("document.querySelectorAll('#tl-c-turns a[href]').length >= 30", 'the long reply in the card');
    // scrolled to its end and held there over two polls, its first links scrolled away above the card (a redraw can scroll it back)
    await soon(`(() => {
      const t = document.getElementById('tl-c-turns'), first = t.querySelector('a[href]');
      t.scrollTop = t.scrollHeight;
      const k = [t.scrollTop, t.scrollHeight].join(), end = t.scrollTop + t.clientHeight >= t.scrollHeight - 1;
      const ok = end && first.getBoundingClientRect().bottom < document.getElementById('tl-card').getBoundingClientRect().top && window.__end === k;
      window.__end = k;
      return ok;
    })()`, 'the long thread scrolled to its end');
    await p.ev("(toast('Thread resolved', { undo: { run: () => {} } }), toastState().hover(true), true)");
    const at = await p.ev(settled);
    await p.ev('toastState().hover(false); true');
    assert.equal(at.foot, true, `setup: Send lies where the toast would sit: ${J(at)}`);
    assert.equal(at.toast, true, `the toast is up: ${J(at)}`);
    assert.equal(at.send, true, `a press at Send meets Send: ${J(at)}`);
    assert.deepEqual(at.over, [], `it is over none of the card's shown controls: ${J(at)}`);
    await none();
  });
});
