// kit-998: a file's peek and its Mermaid diagrams (index.html's peek-kinds lines 6757-6884).
import { autonomyState } from '../autonomy/state';
import { attrs, drawerFor, historySection, peekOf, redraw, showDrawer } from '../peeks';
import { peeksState } from '../peeks/state';
import { esc } from '../shell';
import { $ } from '../shell/page';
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
// ui-candidate: loading (apps-src@2: openFile writes HTML strings and src/shared/ui/'s components are React, so no component renders it)
export function openFile(params: Loose) {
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
  if (txt === undefined) { refetchFile(url); return showDrawer(`${head}<p class="loading">Loading…</p>${tail}`); }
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
      if (ls === undefined) { refetchFile(durl); return showDrawer(`${head}<p class="loading">Loading…</p>${tail}`); }
      if (typeof ls === 'string' && ls.split('\n').includes(`${wk}.md`)) line = `The ${name} is too big to show here: main's ${wk}.md is larger than the dashboard reads.`;
      else if (typeof ls !== 'string' && !/^not found: /.test(String(ls.error))) line = null;
    }
    return showDrawer(`${head}${line ? `<div class="viewer"><div class="md"><p>${esc(line)}</p></div></div>` : `<p class="err">${esc(txt.error)}</p>`}${tail}`);
  }
  const where = `<code>${esc(path)}</code>${ref ? ` at <code>${esc(ref)}</code>` : ''}`;
  // Markdown renders (sanitized: agents write these files) with a toggle back to the raw text.
  const isMd = ['md', 'markdown'].includes(ext) && (window as Loose).marked && (window as Loose).DOMPurify;
  const mode = (() => { try { return localStorage.getItem('devteam.mdview') || 'rendered'; } catch { return 'rendered'; } })();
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
  showDrawer(`${head}
    <div class="viewbar"><span class="grow">${where}</span>${isMd ? `<span class="seg2" role="group" aria-label="View"><button type="button" data-mdview="rendered" aria-pressed="${mode === 'rendered'}">Rendered</button><button type="button" data-mdview="raw" aria-pressed="${mode === 'raw'}">Raw</button></span>` : ''}</div>
    <div class="viewer">${isMd ? `<div class="md" data-md="rendered" ${mode === 'raw' ? 'hidden' : ''}>${rendered}</div>` : ''}<pre data-md="raw" ${isMd && mode !== 'raw' ? 'hidden' : ''}>${esc(txt)}</pre></div>
    ${tail}`);
}
// Mermaid fenced blocks in markdown render as diagrams. The library loads from the CDN only when a
// document has one; offline, or on a diagram with an error, the source stays as a code block.
export let MERMAID: Loose = null;
// kit-998: the page's MERMAID (client.tsx) reads and writes this module's let through MERMAID_SLOT (spec, The view modules)
export const MERMAID_SLOT = { get: () => MERMAID, set: (v: Loose) => { MERMAID = v; } };
export const loadMermaid = async () => {
  try {
    // @ts-ignore: TS2307 for a URL import; the browser loads it (spec S14). turbopackIgnore keeps it the browser's own import()
    MERMAID ??= import(/* turbopackIgnore: true */ 'https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs').then((m: Loose) => m.default);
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
      pre.insertAdjacentHTML('beforebegin', `<p class="err">This diagram didn't render: ${esc(String((e as Loose)?.message ?? e).split('\n')[0])}</p>`);
    }
  }
}
