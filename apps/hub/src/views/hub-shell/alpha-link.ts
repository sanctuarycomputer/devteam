// kit-1768: hub.html's alphaLink, moved as it is with types. draw (boot.ts) calls it on each of its turns.
// `Loose` is `any`: hub.html's values have no declared types.
type Loose = any;

// alpha@1 step 6 (kit-964): "Try the alpha" at the header's end, as the dashboard's page bar has it (the
// same text, target and style, plus order 1): first in the header's DOM, so the View only badge stays its
// last child right after the tabs (kit-250), and drawn last by the flex order. Shown only when GET /alpha.json says the alpha is on and its install
// verified (the laptop hub's and the gateway's), else hidden, as when the status can't be read. draw
// asks on each of its turns, before the list, so a list that fails still asks; resolves to whether
// the link shows, and marks it data-alpha="shown" or "hidden" once each read is done. Each call is a
// turn (alphaLink.turn): a read that answers after a newer turn began writes nothing and resolves to
// what the newest turn's read resolves to (alphaLink.last), so a slow older answer never overrides a
// newer one (kit-1415).
export function alphaLink(): Promise<boolean> {
  let a = document.getElementById('alpha-link') as HTMLAnchorElement;
  if (!a) {
    a = document.createElement('a');
    a.className = 'alpha-link';
    a.id = 'alpha-link';
    a.href = '/next/';
    a.hidden = true;
    a.style.cssText = 'align-self:center;flex:none;font-size:12px;color:var(--muted);white-space:nowrap';
    a.style.order = '1';
    a.textContent = 'Try the alpha';
    document.querySelector('body > header')?.prepend(a);
  }
  const turn = alphaLink.turn = (alphaLink.turn ?? 0) + 1;
  return alphaLink.last = (async () => {
    let s: Loose = null;
    try { const r = await fetch('/alpha.json', { cache: 'no-store' }); if (r.ok) s = await r.json(); } catch {}
    if (turn !== alphaLink.turn) return alphaLink.last as Promise<boolean>;
    a.hidden = !(s?.on === true && s?.verified === true);
    a.dataset.alpha = a.hidden ? 'hidden' : 'shown';
    return !a.hidden;
  })();
}
alphaLink.turn = undefined as number | undefined;
alphaLink.last = undefined as Promise<boolean> | undefined;
