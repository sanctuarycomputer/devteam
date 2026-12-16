'use client';
// alpha@1 step 6 (kit-964): the page bar's "Try the alpha" link (#alpha-link, in html-pagebar) shows only
// when GET /api/alpha says the alpha is on and its install verified; otherwise, or when the status can't
// be read, it stays hidden. Read once as the page loads; alphaLink() reads it again and resolves to
// whether the link shows. Each read done marks the link data-alpha="shown" or "hidden". The /view/ tab
// hides .app, the page bar with it, and asks only its own reads, so it reads nothing at load. The hub's
// header has the same link (hub.html's alphaLink).
// kit-1768: moved from index.html. The shell's markup has the link, hidden (index.tsx); AlphaLink renders nothing, and
// its one effect is the read at load. alphaLink is a window global, a carry-over: test/alpha-link.test.mjs calls it.
import { useEffect } from 'react';
import { expose } from '../../shared/compat';
import { viewer } from './state';

// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export async function alphaLink(): Promise<boolean> {
  const a = document.getElementById('alpha-link');
  if (!a) return false;
  let s: Loose = null;
  try { const r = await fetch('/api/alpha', { cache: 'no-store' }); if (r.ok) s = await r.json(); } catch {}
  a.hidden = !(s?.on === true && s?.verified === true);
  a.dataset.alpha = a.hidden ? 'hidden' : 'shown';
  return !a.hidden;
}
expose('alphaLink', alphaLink);

let read = false; // the read at load has begun

export default function AlphaLink(): null {
  useEffect(() => {
    if (read) return;
    read = true;
    if (!viewer()) void alphaLink();
  }, []);
  return null;
}
