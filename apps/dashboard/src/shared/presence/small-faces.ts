// @ts-nocheck: index.html's JS moved as is (see index.ts).
// kit-1764: index.html's presenceSmallFaces (kit-641; dashboard-shell@8), the dashboard's own: small faces on each sidebar
// link, the page's own tabs, the peek header, the viewer bar and each thread row. The page runs it as its script
// loads, before its boot starts presence; here startPresenceSmallFaces runs it once, from the dashboard's presStart,
// before presence.start, when the markup it watches is there. Its lines are the page's: `$` is the page's own. It is
// handed the client (index.ts) and imports nothing: every lib-dist/ module must load alone in Node.
type Loose = any;
const $ = (id) => document.getElementById(id);

export let presenceSmallFaces: Loose = null;
export function startPresenceSmallFaces({ presence, presenceFaces }: Loose) {
  if (presenceSmallFaces !== null) return;
// Small faces of who else is here (kit-641): on each sidebar link, the page's own tabs, the peek header, the viewer
// bar and each thread row, from presence's draw (dashboard-shell@8). One span per target, written only when its
// HTML changes; an observer on the page and the Threads lists puts them back after a redraw (never on all of
// #threads: its Terminal is rewritten on every update). Nothing before a welcome; greyed while not live.
  presenceSmallFaces = (() => {
  let state = null, asked = false;
  const OWN_TABS = { goals: 'goals-pane', sensors: 'sensors-pane', loop: 'loop-pane', progress: 'pg-pane' };
  // every target: its element, where its span goes, its test, whether it sits inside a tab, link or row
  function targets(spot) {
    const out = [];
    for (const a of document.querySelectorAll('.side nav.nav a[href^="#"]')) {
      const id = a.getAttribute('href').slice(1);
      out.push({ key: `nav:${id}`, host: a, before: a.querySelector(':scope > .count'), test: (at) => at.page === id, inside: true });
    }
    for (const [pg, pane] of Object.entries(OWN_TABS)) {
      const tabs = [...document.querySelectorAll(`main.page section[data-page="${pg}"] [role="tab"][aria-controls="${pane}"]`)];
      const first = tabs[0]?.getAttribute('data-tab') ?? null;
      for (const tab of tabs) {
        const id = tab.getAttribute('data-tab');
        out.push({ key: `tab:${pg}:${id}`, host: tab, before: null, test: (at) => at.page === pg && (at.tab ?? first) === id, inside: true });
      }
    }
    const end = document.querySelector('.drawer-head .end');
    if (end && spot && spot.peek) out.push({ key: 'peek', host: end, before: end.firstChild, test: (at) => at.peek === spot.peek, inside: false });
    const bar = document.querySelector('.av-bar'), head = bar && bar.querySelector(':scope > .av-head');
    if (head && spot && spot.art) out.push({ key: 'art', host: bar, before: head.nextSibling, test: (at) => at.art === spot.art, inside: false });
    for (const list of [$('th-pane'), $('th-inbox')]) {
      for (const row of list ? list.querySelectorAll('[data-tl-open]') : []) {
        const id = row.getAttribute('data-tl-open');
        out.push({ key: `thread:${id}`, host: row, before: null, test: (at) => at.thread === id, inside: true });
      }
    }
    return out;
  }
  const written = new WeakMap();
  function draw() {
    asked = false;
    const s = state;
    const seen = new Set();
    for (const t of s && s.ever ? targets(s.spot) : []) {
      const html = presenceFaces.small(presenceFaces.where(s.people, { you: s.you, test: t.test }), { inside: t.inside });
      let span = [...t.host.children].find((e) => e.matches('[data-presence-sm]'));
      if (!span) {
        // nobody there: the target keeps the children it has without presence
        if (html === '') continue;
        span = document.createElement('span');
        span.className = 'pres-sm';
        span.setAttribute('data-presence-sm', t.key);
        t.host.insertBefore(span, t.before && t.before.parentNode === t.host ? t.before : null);
      }
      seen.add(span);
      if (written.get(span) !== html) {
        // a face that had focus keeps it: the same person's face (or +n) in the new stack
        const had = span.contains(document.activeElement) ? document.activeElement : null;
        const key = had && (had.getAttribute('data-face') ?? (had.classList.contains('pres-more') ? '+' : null));
        span.innerHTML = html;
        written.set(span, html);
        const back = key === '+' ? span.querySelector('.pres-more') : key ? [...span.querySelectorAll('[data-face]')].find((e) => e.getAttribute('data-face') === key) : null;
        if (back) back.focus();
      }
      span.classList.toggle('pres-stale', !s.live && html !== '');
    }
    // a stack whose target is gone (a peek closed, the viewer shut): emptied
    for (const span of document.querySelectorAll('[data-presence-sm]')) {
      if (!seen.has(span) && written.get(span) !== '') { span.innerHTML = ''; written.set(span, ''); span.classList.remove('pres-stale'); }
    }
  }
  const ask = () => { if (!asked) { asked = true; requestAnimationFrame(draw); } };
  // drawn in the block's draw, before its popover marks the face it was opened from and places itself there
  presence.onDraw((x) => { state = x; draw(); });
  const obs = new MutationObserver(ask);
  for (const el of [document.querySelector('main.page'), $('th-pane'), $('th-inbox')]) if (el) obs.observe(el, { childList: true, subtree: true });
  return { draw };
  })();
}
