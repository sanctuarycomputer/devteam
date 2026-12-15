// page-parts@1 (kit-1759): Copy link and this page's own permalinks, filled by kit-1773 (index.html's
// copyLinkButton, permalinkPrefixes and permalinkHead).
//   copyLinkButton(kind, opts)  unfilled: ''
//   permalinkPrefixes()         unfilled: [], so linkify reads no permalink
//   permalinkHead(href)         unfilled: null
// The port replaces the bodies and takes the names out of UNFILLED; the signatures stay. A lib module: it imports
// no code, and touches no DOM at import.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['copyLinkButton', 'permalinkPrefixes', 'permalinkHead'];

export function copyLinkButton(_kind?: Loose, _opts?: Loose): string { return ''; }
export function permalinkPrefixes(): string[] { return []; }
export function permalinkHead(_href?: Loose): string | null { return null; }
