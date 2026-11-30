// kit-1103: the compound box (index.html's compound-box region, kit-711), as index.html has it, with types and
// exports: the one box every owner text field is drawn in. The statements the region runs as it loads (its
// listeners and the MutationObserver) are in bootCompoundBox(), in index.html's order; client.tsx's effect calls it
// once after bootAttachments() (APPS.md, apps-src@2: a view's module starts no work at its top level).
// The one box every owner text field is drawn in (kit-711; design question-threads.md, The text box): one border
// holding the field, kit-171's pills (a box that takes files) and a bottom row with the paperclip and the send key's
// hint; the field's main button sits outside it, to its right, bottom-aligned. A box that takes files is still
// .dropbox[data-drop=key], so drawPills, moveAttach and the drop listener find it. A secret's box is marked
// data-cb-secret (never data-secret, which stays the field's) and takes no files: its file is read into the field.
import { esc } from '../shell';
import { addFiles, pillsHtml } from './pills';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` is a type only (SWC strips it).
type Loose = any;

// guarded: the prerender on Node has no navigator
export const MAC = typeof navigator !== 'undefined' && (/Mac|iPhone|iPad|iPod/.test(navigator.platform || '') || /Mac OS X|iPhone|iPad/.test(navigator.userAgent || ''));
export const SEND_HINT = MAC ? '⌘↵ to send' : 'Ctrl+↵ to send';
// ui-candidate: compound-box (the box is page markup strings; a sweep may take it)
export function compoundBox({ key = '', field, button = '', files = true, secret = null }: { key?: string; field: string; button?: string; files?: boolean; secret?: 'text' | 'file' | null }): string {
  const take = files && !secret;
  const clip = take || secret ? `<button type="button" class="ghost icon-btn" data-cb-clip="${esc(key || secret || 'files')}" aria-label="Attach files" title="Attach files"><i class="icon-paperclip" aria-hidden="true"></i></button>` : '';
  // a file secret's own input[data-secret] is its chooser
  const chooser = take ? '<input type="file" multiple hidden data-cb-file>' : secret === 'text' ? '<input type="file" hidden data-cb-file>' : '';
  return `<div class="cb-row"><div class="dropbox cbox"${take ? ` data-drop="${esc(key)}"` : ''}${secret ? ` data-cb-secret="${esc(secret)}"` : ''}>${field}${take ? `<div class="pills">${pillsHtml(key)}</div>` : ''}<div class="cbar">${clip}${chooser}<span class="cb-hint" title="${MAC ? 'Cmd' : 'Ctrl'}+Enter sends; Enter adds a line">${SEND_HINT}</span></div></div>${button}</div>`;
}
// A box's height follows its text: one line (34 px) empty, at most 160 px, then it scrolls inside. A hidden box
// (scrollHeight 0) is left as it is: it gets its height when it shows. The scrolled containers above it keep their
// place while it is measured at height auto.
// The cap is the box's max-height (160 px, compound-box-css).
export const CB_MIN = 34;
export function cbGrow(t: Loose) {
  if (!t.scrollHeight) return;
  const kept: Loose[] = [];
  for (let x = t.parentElement; x; x = x.parentElement) if (x.scrollTop) kept.push([x, x.scrollTop]);
  const y = window.scrollY;
  t.style.height = 'auto';
  const full = t.scrollHeight, cap = parseFloat(getComputedStyle(t).maxHeight) || Infinity;
  t.style.height = `${Math.min(cap, Math.max(CB_MIN, full))}px`;
  const ov = full > cap ? 'auto' : 'hidden';
  if (t.style.overflowY !== ov) t.style.overflowY = ov;
  for (const [x, top] of kept) if (x.scrollTop !== top) x.scrollTop = top;
  if (window.scrollY !== y) window.scrollTo(window.scrollX, y);
}
// A secret's file goes into its field in the browser, never uploaded: a text secret takes the file's text, a file
// secret's input the file itself (as restoreSecretDrafts gives it back), each with the event typing or choosing fires.
export async function secretRead(box: Loose, file: Loose) {
  if (box.dataset.cbSecret === 'file') {
    const el = box.querySelector('input[type=file][data-secret]');
    if (!el) return;
    const dt = new DataTransfer();
    dt.items.add(file);
    el.files = dt.files;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  const was = box.querySelector('textarea[data-secret]');
  if (!was) return;
  const name = was.dataset.secret, text = await file.text();
  // a redraw while it was read put a new field in its place
  const el = was.isConnected ? was : document.querySelector(`textarea[data-secret="${CSS.escape(name)}"]`);
  if (!el) return;
  el.value = text;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export function bootCompoundBox() {
  // cbGrow is called through window, as index.html calls it by name: expose() registers it and a test may wrap it
  // (test/compound-box.test.mjs:312)
  document.addEventListener('input', (e: Loose) => { if (e.target.matches?.('.cbox textarea')) (window as Loose).cbGrow(e.target); });
  // After a draw: a box added (a redraw putting a draft back, a card built, a peek drawn) or shown (a hidden or open
  // change on what holds one) grows once, on the next frame. A record that touches no box (the terminal's rows,
  // presence, a poll's other writes) costs one matches/querySelector and no layout.
  const CB_DUE = new Set<Loose>();
  let CB_FRAME = 0;
  const cbDue = (el: Loose) => { for (const t of el.matches('.cbox') ? el.querySelectorAll('textarea') : el.querySelectorAll('.cbox textarea')) CB_DUE.add(t); };
  new MutationObserver((recs: Loose) => {
    for (const r of recs) {
      if (r.type === 'attributes') { if (r.target.querySelector?.('.cbox')) cbDue(r.target); continue; }
      for (const n of r.addedNodes) if (n.nodeType === 1 && (n.matches('.cbox') || n.querySelector('.cbox'))) cbDue(n);
    }
    if (CB_DUE.size && !CB_FRAME) CB_FRAME = requestAnimationFrame(() => {
      CB_FRAME = 0;
      const due = [...CB_DUE];
      CB_DUE.clear();
      // the page's global, as index.html calls it by name: expose() registers it and a test may wrap it (compound-box:312)
      for (const t of due) if (t.isConnected) (window as Loose).cbGrow(t);
    });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });
  // The paperclip opens its box's own chooser. What is chosen goes to kit-171's addFiles under the box's key, or, in
  // a secret's box, is read into the field (secretRead). At View, the chooser's click in a box that takes files is a
  // write (VIEW_WRITES: .dropbox[data-drop] input), stopped with the toast; a secret's box opens it, as typing does.
  document.addEventListener('click', (e: Loose) => {
    const clip = e.target.closest?.('[data-cb-clip]');
    if (!clip) return;
    clip.closest('.cbox')?.querySelector('input[data-cb-file], input[type=file][data-secret]')?.click();
  });
  document.addEventListener('change', (e: Loose) => {
    const f = e.target;
    if (!f.matches?.('.cbox input[data-cb-file]')) return;
    const box = f.closest('.cbox'), files = [...(f.files || [])];
    if (box.dataset.cbSecret) { if (files[0]) secretRead(box, files[0]); } else if (box.dataset.drop && files.length) addFiles(box.dataset.drop, files);
    f.value = '';
  });
  // A paste that carries a file, in a secret's box, is read in; any other paste is the browser's.
  document.addEventListener('paste', (e: Loose) => {
    const box = e.target.closest?.('.cbox[data-cb-secret]');
    const file = e.clipboardData?.files?.[0];
    if (!box || !file) return;
    e.preventDefault();
    secretRead(box, file);
  });
  // a file secret's box names the file chosen, or None
  document.addEventListener('change', (e: Loose) => {
    const f = e.target;
    if (!f.matches?.('.cbox[data-cb-secret="file"] input[type=file][data-secret]')) return;
    const n = f.closest('.cbox').querySelector('.cb-fname');
    if (n) n.textContent = f.files?.[0]?.name || 'None';
  });
}
