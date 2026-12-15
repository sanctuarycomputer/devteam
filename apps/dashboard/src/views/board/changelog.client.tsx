'use client';
// kit-1770: what index.html runs at load for Progress's Changelog tab (#1074), run once from ChangelogClient's effect, when
// the page's markup is in the DOM: the tab bar, Show more and the release tables' sort, Show maintenance's press (in
// index.html a line of the page bar's one click listener, the rest of which is overview/boot.ts's; its own listener
// here) and the tick. Its top level registers READ_OK, which test/progress-changelog.chrome.test.mjs reads in the page.
import { useEffect } from 'react';
import { bindTabBar } from '../shell';
import { $ } from '../shell/page';
import { pageTabGo } from '../shell/page-tab';
import { shell } from '../shell/state';
import { clHold, pageClock } from './changelog';
import { CL_SHOW, CL_SORT, PG_TABS, clTick } from './changelog.draw';
import { setFilters } from './filters';
import { renderProgress } from './progress';
// `Loose` is `any`: index.html's events and values have no declared types.
type Loose = any;

// index.html's top-level `let READ_OK`
if (typeof window !== 'undefined') Object.defineProperty(window, 'READ_OK', { get: () => pageClock.READ_OK, set: (v: any) => { pageClock.READ_OK = v; }, configurable: false });

function bootChangelog() {
  bindTabBar($('pg-tabs') as Loose, { onSelect: (id: Loose) => { if (PG_TABS.some((x) => x.id === id)) pageTabGo('progress', 'pt', id, 'overview'); } });
  // Show more, and a release table's sort: drawn again at once
  $('progress')!.addEventListener('click', (e: Loose) => {
    const b = e.target.closest?.('button[data-cl-more]');
    const s = e.target.closest?.('.cl-rel button.sort[data-col]');
    const from = b ? CL_SHOW[b.dataset.clMore === 'feed' ? 'feed' : 'releases'] : -1;
    if (b) { if (b.dataset.clMore === 'feed') CL_SHOW.feed += 100; else CL_SHOW.releases += 4; }
    else if (s) {
      const k = s.closest('.cl-rel').dataset.rel, col = Number(s.dataset.col), was = CL_SORT[k] || { col: 2, dir: -1 };
      CL_SORT[k] = was.col === col ? { col, dir: -was.dir } : { col, dir: col === 0 ? 1 : -1 };
    } else {
      // a release table's row opens its ticket's peek (a link inside it is its own)
      const tr = e.target.closest?.('.cl-rel tr[data-row]');
      const a = tr && !e.target.closest('a, button') ? tr.querySelector('a.cl-link') : null;
      if (a) location.hash = a.getAttribute('href');
      return;
    }
    if (shell.DATA) renderProgress();
    // Show more's button changes or goes: focus moves to the first row or release it showed (its link, else itself)
    if (b) {
      const el: Loose = b.dataset.clMore === 'feed' ? $('cl-feed')!.children[from] : document.querySelectorAll('#cl-releases .cl-rel')[from]?.querySelector('.card-head .tag');
      if (el) { const a = el.matches('a') ? el : el.querySelector('a'); if (a) a.focus(); else { if (!el.hasAttribute('tabindex')) el.tabIndex = -1; el.focus(); } }
    }
    if (s) (document.querySelector(`.cl-rel[data-rel="${CSS.escape(s.closest('.cl-rel')?.dataset.rel ?? '')}"] button.sort[data-col="${s.dataset.col}"]`) as Loose)?.focus();
  });
  setInterval(clTick, 1000);
  document.querySelector('.pagebar .extra')!.addEventListener('click', (e: Loose) => {
    const mt = e.target.closest?.('button[data-f="maint"]');
    if (mt && shell.PAGE_NOW === 'progress') { clHold.CL_HOLD = true; setFilters('progress', { maint: mt.getAttribute('aria-pressed') === 'true' ? '' : '1' }); }
  });
}

let booted = false; // bootChangelog() has run

export default function ChangelogClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    bootChangelog();
  }, []);
  return null;
}
