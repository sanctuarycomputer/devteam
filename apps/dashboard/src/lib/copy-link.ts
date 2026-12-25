// page-parts@1 (kit-1759), filled by kit-1773 from index.html's permalinkHead and copyLink regions (#990, #1149): the
// Copy link button, and the prefixes that make a URL this dashboard's own. The press, the click on a permalink and the
// bars' buttons are views/thread-parts/links.ts's.
//   copyLinkButton(kind, opts)  the button's HTML
//   permalinkPrefixes()         the hub's base when one was accepted, then this page
//   permalinkHead(href)         '#' + the rest of a URL of this dashboard's own, else null
// A lib module: it imports no code and touches no DOM at import. What it reads of the page is given once by bootLinks()
// (wireCopyLink), before the page's first read draws anything; until then each gives what its stub gave.
// UNFILLED stays, empty: the seam tests read it.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = [];

type Page = { esc: (s: Loose) => string; hubRoute: { HUB_BASE: string | null }; viewer: () => unknown };
let page: Page | null = null;
export function wireCopyLink(p: Page): void { page = p; }

// The prefixes that make a pasted URL this dashboard's own: the hub's base when kit-268 accepted one, then this
// page. The base is read at each call (hubRoute.HUB_BASE).
export function permalinkPrefixes(): string[] {
  if (!page) return [];
  const out: string[] = [], { HUB_BASE } = page.hubRoute;
  if (typeof HUB_BASE === 'string' && HUB_BASE) out.push(HUB_BASE);
  out.push(page.viewer() ? location.origin + '/#' : location.origin + location.pathname + '#');
  return out;
}
// '#' + the rest when href starts with one of the prefixes and something follows, else null.
export function permalinkHead(href?: Loose): string | null {
  if (typeof href !== 'string') return null;
  for (const pre of permalinkPrefixes()) if (href.startsWith(pre) && href.length > pre.length) return '#' + href.slice(pre.length);
  return null;
}
// A Copy link button: the icon form (the bars, the thread card) named by aria-label and title, the text form (menus,
// cards, turns) by its words. data: data-cl-<key> attributes (a menu's id and open, a turn's u, an answered card's id).
export function copyLinkButton(kind?: Loose, { icon = false, data = {} }: Loose = {}): string {
  if (!page) return '';
  const { esc } = page;
  const attrs = Object.entries(data).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => ` data-cl-${k}="${esc(v)}"`).join('');
  return `<button type="button" class="ghost${icon ? ' icon-btn' : ''} copy-link" data-copy-link="${kind}"${attrs}${icon ? ' aria-label="Copy link" title="Copy link"><i class="icon-link" aria-hidden="true"></i>' : '>Copy link'}</button>`;
}
