// kit-998: a file's peek and its Mermaid diagrams (index.html's peek-kinds lines 6757-6884).
import { SHELL_ROUTES } from '../../lib/shell-routes';
import { flash, unflash } from '../../shared/flash/flash';
import { loadingHtml } from '../../shared/ui/loading';
import { autonomyState } from '../autonomy/state';
import { goHead } from '../data';
import { attrs, drawerFor, historySection, peekOf, redraw, showDrawer } from '../peeks';
import { peeksState } from '../peeks/state';
import { bindTabBar, esc, headFor, parseHead, tabBar } from '../shell';
import { tabPanel } from '../../shared/shell/shell';
import { BASE_PATH } from '../../shared/paths';
import { $ } from '../shell/page';
import { replaceEntry } from '../shell/pop';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;
// marked and DOMPurify are the page's globals, as index.html's (index.html:23-24 loads them from jsdelivr). The app bundles them
// (kit-997: marked 12.0.2, dompurify 3.4.18) and peeks/client.tsx puts them on the page; openFile and drawMermaid read them
// as index.html does, guarded by window.marked && window.DOMPurify where index.html guards.
declare const marked: Loose, DOMPurify: Loose;


// A file's text, kept per URL and fetched again on each refresh (a spec its worker is writing changes);
// one fetch at a time per URL.
export const FILES = new Map();
export const FILE_FLIGHT = new Map();
export function refetchFile(url: Loose) {
  if (FILE_FLIGHT.has(url)) return FILE_FLIGHT.get(url);
  const pr = (async () => {
    try { const r = await fetch(url); const t = await r.text(); if (!r.ok) throw new Error(t); FILES.set(url, t); }
    catch (e) { if (!FILES.has(url)) FILES.set(url, { error: (e as Loose).message }); }
    finally { FILE_FLIGHT.delete(url); }
    redraw();
  })();
  FILE_FLIGHT.set(url, pr);
  return pr;
}
// A file peek's view (dashboard-shell@3 §6): the head's view when raw or rendered (the first one), else the remembered
// devteam.mdview, else Rendered. FILE_SHOWN: the view drawn in the open file peek (null: no bar); FILE_FOCUS: the tab
// a choice moved the focus to, put on its new copy once the peek is drawn again.
let FILE_SHOWN: Loose = null, FILE_FOCUS: Loose = null;
const FILE_VIEWS = ['rendered', 'raw'];
function fileView(params: Loose) {
  const v = params.get('view');
  if (FILE_VIEWS.includes(v)) return v;
  try { const m: Loose = localStorage.getItem('devteam.mdview'); if (FILE_VIEWS.includes(m)) return m; } catch {}
  return 'rendered';
}
// the head on screen with its file peek's view set to v, written last (any other view dropped): the same page, the
// file's p (kit-268)
function fileHead(v: Loose) {
  const h: Loose = parseHead(location.hash, SHELL_ROUTES), q = new URLSearchParams(h.state.p.slice(5));
  q.delete('view');
  q.append('view', v);
  return headFor({ page: h.page, state: { ...h.state, p: `file?${q}` } });
}
// A choice of view in a file peek (dashboard-shell@3 §7): the entry it leaves names the view it showed (so Back shows
// it again whatever devteam.mdview says), the choice is remembered, then the same page with the file's p at
// view=<choice> is a new entry over the peek, drawn from the file cache by the route; the focus follows to the new tab.
// A file opened over another head (a review page's link: the address names no file peek) switches in place, as
// before. A choice the address already names (made again before its draw) makes no second entry.
export function bootFilePeek() {
  bindTabBar($('drawer-body') as Loose, { onSelect: (id: Loose) => {
    if ((peeksState.DRAWER as Loose).kind !== 'file' || !FILE_VIEWS.includes(id) || id === FILE_SHOWN || FILE_SHOWN === null) return;
    // the file peek the address names (kit-268): the head's p when it is a file's (a canonical p head, or a legacy
    // #file? head not routed yet, whose parse carries the same p)
    const p = (parseHead(location.hash, SHELL_ROUTES) as Loose).state?.p;
    const at = typeof p === 'string' && p.startsWith('file?') ? new URLSearchParams(p.slice(5)) : null;
    if (!at) {
      try { localStorage.setItem('devteam.mdview', id); } catch {}
      const q = new URLSearchParams((peeksState.DRAWER as Loose).arg || '');
      q.delete('view');
      q.append('view', id);
      FILE_FOCUS = id;
      return void openFile(q);
    }
    // the address already names this choice (its entry is made, its draw on the way), or names another file (a link
    // followed from the peek, not routed yet): nothing to choose on this bar
    if (at.get('view') === id || at.get('path') !== (peeksState.DRAWER as Loose).id) return;
    replaceEntry(history.state, '', fileHead(FILE_SHOWN));
    try { localStorage.setItem('devteam.mdview', id); } catch {}
    FILE_FOCUS = id;
    goHead(fileHead(id));
  } });
}
export function openFile(params: Loose) {
  FILE_SHOWN = null;
  const path = params.get('path'), title = params.get('title') || path, ref = params.get('ref'), repo = params.get('repo');
  drawerFor('file', path, params);
  const url = `/api/file?${new URLSearchParams({ path, ...(ref ? { ref } : {}), ...(repo ? { repo } : {}) })}`;
  (peeksState.DRAWER as Loose).url = url;
  const ext = (path.split('.').pop() || '').toLowerCase();
  const p = peekOf('file', path, { ...(ref ? { ref } : {}), ...(repo ? { repo } : {}) });
  const head = `<h2 id="drawer-title">${esc(title)}</h2>${attrs({ id: path, idTip: 'Its path in the repository.', peek: p, noRecord: true, computed: [['Version', `<code>${esc(ref || 'main')}</code>`, 'The branch or commit it is read from; committed content only.'], ['Commits', p?.history?.length ? esc(p.history.length) : '', 'Commits that changed it (the latest 60).']] })}`;
  const tail = historySection(p, path);
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return showDrawer(`${head}<div class="viewer"><img src="${esc(url)}" alt="${esc(title)}"></div>${tail}`);
  if (['html', 'pdf'].includes(ext)) return showDrawer(`${head}<div class="viewer"><iframe sandbox src="${esc(url)}" title="${esc(title)}"></iframe></div><p class="meta"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open in a new tab</a></p>${tail}`);
  // The project's self.md or exterior.md read at main (kit-137, kit-866): a plain document (self@2, exterior@2),
  // rendered as any Markdown file whatever dashboard-data carries, and one main lacks is not drafted yet. The
  // project's: the path the page assumes for the strategy until a governance listing is read, then one that
  // listing shows in its Project section.
  const wk = ref || repo || ext !== 'md' ? undefined : ['self', 'exterior'].find((k: Loose) => (autonomyState.GOV.files
    ? autonomyState.GOV.files.some((f: Loose) => f?.group === 'project' && f.path === path) && (path === `${k}.md` || path.endsWith(`/${k}.md`))
    : path === `docs/devteam/project/${k}.md`));
  const txt = FILES.get(url);
  if (txt === undefined) { refetchFile(url); return showDrawer(`${head}${loadingHtml({ html: 'Loading…' })}${tail}`); }
  // a read that failed (kit-739): flashed again only when its error changes (said), cleared once it reads
  const said = ((openFile as Loose).said ??= new Map()), fkey = `file-load:${url}`;
  if (typeof txt !== 'string') {
    // The server answers `not found:` both for a file main lacks and for one over its read cap (kit-909). For the
    // project's Self or Exterior, main's listing of the file's folder (git show of a tree lists its names) tells
    // them apart: a file it names is there but too big, one it doesn't (or no folder) is not drafted yet. A
    // folder read that fails otherwise leaves the file's own error.
    let line: Loose = null;
    if (wk && /^not found: /.test(String(txt.error))) {
      const name = wk === 'self' ? 'Self' : 'Exterior', dir = path.split('/').slice(0, -1).join('/');
      line = `The ${name} is not drafted yet: main has no ${wk}.md.`;
      const durl = dir && `/api/file?${new URLSearchParams({ path: dir })}`;
      const ls = durl ? FILES.get(durl) : '';
      if (ls === undefined) { refetchFile(durl); return showDrawer(`${head}${loadingHtml({ html: 'Loading…' })}${tail}`); }
      if (typeof ls === 'string' && ls.split('\n').includes(`${wk}.md`)) line = `The ${name} is too big to show here: main's ${wk}.md is larger than the dashboard reads.`;
      else if (typeof ls !== 'string' && !/^not found: /.test(String(ls.error))) line = null;
    }
    // a file main lacks is no such file, not a read that failed: its line stays in the peek, and no flash
    const missing = !line && /^not found: /.test(String(txt.error));
    if (line || missing) { said.delete(fkey); unflash(fkey); }
    else if (said.get(fkey) !== txt.error) {
      said.set(fkey, txt.error);
      flash({ key: fkey, tone: 'error', clears: 'fix', at: 'peek', text: 'Could not read the file:', detail: String(txt.error ?? ''), action: { label: 'Retry', run: async () => {
        FILES.delete(url);
        await refetchFile(url);
        if (typeof FILES.get(url) === 'string') { said.delete(fkey); unflash(fkey); }
      } } });
    }
    return showDrawer(`${head}${line ? `<div class="viewer"><div class="md"><p>${esc(line)}</p></div></div>` : missing ? `<p class="err nf">${esc(txt.error)}</p>` : ''}${tail}`);
  }
  said.delete(fkey); unflash(fkey);
  const where = `<code>${esc(path)}</code>${ref ? ` at <code>${esc(ref)}</code>` : ''}`;
  // Markdown renders (sanitized: agents write these files) with a toggle back to the raw text.
  const isMd = ['md', 'markdown'].includes(ext) && (window as Loose).marked && (window as Loose).DOMPurify;
  const mode = fileView(params);
  let rendered = isMd ? DOMPurify.sanitize(marked.parse(txt, { gfm: true }), { FORBID_TAGS: ['style', 'form', 'input'], FORBID_ATTR: ['style'] }) : '';
  if (isMd && wk) {
    // After the sanitizer. A version 1 file's fenced self or exterior block is left out (Raw shows the file as it
    // is). A link with no scheme has no page here: one to a Markdown file in the same folder (a reference, as
    // strategy.md) opens that file's peek at main, and any other (a part's folder or file, an anchor) shows as its words.
    const doc = document.createElement('template');
    doc.innerHTML = rendered;
    for (const c of doc.content.querySelectorAll('pre > code.language-self, pre > code.language-exterior')) c.parentElement!.remove();
    const dir = path.split('/').slice(0, -1);
    for (const a of doc.content.querySelectorAll('a')) {
      const h = a.getAttribute('href') ?? '';
      if (/^[a-z][a-z0-9+.-]*:/i.test(h)) continue;
      // resolved from the file's folder as self@2 resolves a part (its anchor and query dropped, % decoded);
      // a reference is an .md whose folder is the file's own
      let to: Loose = null;
      try {
        const segs = [...dir];
        for (const s of decodeURIComponent(h.replace(/[#?].*$/, '')).split('/')) {
          if (s === '..') { if (!segs.length) throw new Error('outside the repo'); segs.pop(); } else if (s && s !== '.') segs.push(s);
        }
        if (!h.startsWith('/') && /\.md$/i.test(segs.at(-1) ?? '') && segs.slice(0, -1).join('/') === dir.join('/')) to = segs.join('/');
      } catch {}
      if (to) a.setAttribute('href', `#file?${new URLSearchParams({ path: to })}`);
      else a.replaceWith(...a.childNodes);
    }
    rendered = doc.innerHTML;
  }
  if (isMd) peeksState.AFTER.push(() => renderMermaid($('drawer-body')!.querySelector('.md')));
  // Rendered and Raw: a sub tab bar (each tab keeping its data-mdview hook) whose one panel, peek-pane, holds both views
  const viewTabs = [{ id: 'rendered', label: 'Rendered' }, { id: 'raw', label: 'Raw' }];
  const viewer = `<div class="viewer">${isMd ? `<div class="md" data-md="rendered" ${mode === 'raw' ? 'hidden' : ''}>${rendered}</div>` : ''}<pre data-md="raw" ${isMd && mode !== 'raw' ? 'hidden' : ''}>${esc(txt)}</pre></div>`;
  if (isMd) FILE_SHOWN = mode;
  showDrawer(`${head}
    <div class="viewbar"><span class="grow">${where}</span>${isMd ? tabBar({ tabs: viewTabs, selected: mode, panel: 'peek-pane', size: 'sub' }).replace(/ data-tab="(rendered|raw)"/g, ' data-tab="$1" data-mdview="$1"') : ''}</div>
    ${isMd ? tabPanel({ panel: 'peek-pane', tabs: viewTabs, selected: mode }, viewer) : viewer}
    ${tail}`);
  if (FILE_FOCUS) { const to = FILE_FOCUS; FILE_FOCUS = null; ($('drawer-body') as Loose).querySelector(`[data-mdview="${to}"]`)?.focus(); }
}
// Mermaid fenced blocks in markdown render as diagrams. The library loads only when a document has one; when
// it can't load, or on a diagram with an error, the source stays as a code block.
export let MERMAID: Loose = null;
// kit-998: the page's MERMAID (client.tsx) reads and writes this module's let through MERMAID_SLOT (spec, The view modules)
export const MERMAID_SLOT = { get: () => MERMAID, set: (v: Loose) => { MERMAID = v; } };
// kit-1966: mermaid 11.4.1's single-file dist/mermaid.min.js, vendored byte for byte under public/vendor/mermaid/
// (test/apps-vendor-render.test.mjs), loaded by a <script> under the base path with its integrity, so the page's own
// script-src 'self' allows it. It sets globalThis.mermaid. (The ESM build's .mjs chunks are no type the app's server serves.)
export const MERMAID_LIB = {
  js: '/vendor/mermaid/mermaid.min.js', sri: 'sha384-rbtjAdnIQE/aQJGEgXrVUlMibdfTSa4PQju4HDhN3sR2PmaKFzhEafuePsl9H/9I',
};
export const loadMermaid = async () => {
  try {
    MERMAID ??= new Promise((ok: Loose, no: Loose) => {
      const s = document.createElement('script');
      s.src = BASE_PATH + MERMAID_LIB.js; s.integrity = MERMAID_LIB.sri; s.crossOrigin = 'anonymous';
      s.onload = () => ((globalThis as Loose).mermaid?.render ? ok((globalThis as Loose).mermaid) : no(new Error('no mermaid')));
      s.onerror = () => no(new Error('Mermaid did not load'));
      document.head.append(s);
    });
    return await MERMAID;
  } catch (e) { MERMAID = null; throw e; }
};
// One diagram, as sanitized SVG text: initialize, render, sanitize. Throws when Mermaid can't load
// or the diagram doesn't render.
export let MMD_N = 0;
export async function drawMermaid(text: Loose) {
  const mermaid = await loadMermaid();
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  // Agents write these documents: a diagram's own %%{init}%% directive could set themeCSS and restyle
  // the owner's page (the SVG keeps its <style>). Directives are stripped and the theme keys locked.
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'neutral', fontFamily: getComputedStyle(document.body).fontFamily, htmlLabels: false, flowchart: { htmlLabels: false },
    secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'theme', 'themeCSS', 'themeVariables', 'fontFamily', 'htmlLabels', 'flowchart', 'darkMode'] });
  const src = text.replace(/%%\{[\s\S]*?\}%%/g, '').replace(/^\s*---\n[\s\S]*?\n---\s*\n/, '');
  const { svg } = await mermaid.render(`mmd-${Date.now()}-${++MMD_N}`, src);
  return DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true }, ADD_TAGS: ['style'] });
}
export async function renderMermaid(root: Loose) {
  // a diagram that doesn't render keeps its source as a code block, and an error flash under the peek's head says
  // why (kit-739): the first one's error, and how many; flashed again only when that changes (said), and gone
  // once the file's diagrams all render. The key is the peek's as it opened, before the waits below.
  const key = `diagram:${peeksState.DRAWER.kind}/${peeksState.DRAWER.id}`, failed: string[] = [], said = ((renderMermaid as Loose).said ??= new Map());
  const blocks = root ? [...root.querySelectorAll('pre > code.language-mermaid')] : [];
  if (!blocks.length) return;
  try { await loadMermaid(); } catch { return; }
  for (const code of blocks) {
    const pre = code.parentElement;
    try {
      const fig = document.createElement('figure');
      fig.className = 'diagram';
      fig.innerHTML = await drawMermaid(code.textContent);
      pre.replaceWith(fig);
    } catch (e) {
      failed.push(String((e as Loose)?.message ?? e).split('\n')[0]);
    }
  }
  if (!failed.length) { said.delete(key); unflash(key); return; }
  const text = failed.length === 1 ? "This diagram didn't render:" : `${failed.length} diagrams didn't render; the first:`;
  if (said.get(key) === `${text}\n${failed[0]}`) return;
  said.set(key, `${text}\n${failed[0]}`);
  flash({ key, tone: 'error', clears: 'fix', at: 'peek', text, detail: failed[0] });
}
