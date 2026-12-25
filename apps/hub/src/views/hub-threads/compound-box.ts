// kit-1110: hub-threads, the thread card's one box: hub.html's hub-compound-box region at main (44237a98), kit-721's
// box (090b7127) with kit-1108's pill card (23eedf1d: putAttach through attKey, ATT_MOVED, resolveAttach), ported
// statement for statement in hub.html's order and words. Nothing runs at the module's top level but its
// declarations: the region's listeners are in bootCompoundBox(), which bootThreads() runs once.
import { tLine } from '../../lib/hub-threads-rules';
import { escHtml } from '@shared/shell/shell';
import { el } from '../hub-overview';
import { oaToast } from '../hub-settings';
import { $ } from '../hub-shell/panes';
import { tlReport } from './send';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- nodes with attached fields, and the server's JSON
type Loose = any;

/* hub-compound-box start */
// The thread card's box is kit-711's one box (design question-threads.md, The text box; owner D5, E1): one border
// holding the field, the file pills and a bottom row with the paperclip and the send key's hint, Send outside it to
// its right. Files come by the paperclip, a drop or a paste; each uploads at once through POST /upload (kit-724: the
// laptop hub's own, or on a box the gateway's) and is a pill until it goes with the words. A refused file gets no
// pill: the box says why under it. The pills live here, per card key (a draft's new:…, a thread's id), so the
// card's rebuild keeps them.
// (the server's prerender has no navigator: there it is false, and the browser's own load reads it)
const MAC = typeof navigator !== 'undefined' && (/Mac|iPhone|iPad|iPod/.test(navigator.platform || '') || /Mac OS X|iPhone|iPad/.test(navigator.userAgent || ''));
const SEND_HINT = MAC ? '⌘↵ to send' : 'Ctrl+↵ to send';
// Ctrl+Enter (Cmd+Enter on a Mac) sends; Enter and Shift+Enter are new lines
export const sendKey = (e: Loose) => e.key === 'Enter' && (MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.shiftKey && !e.altKey && !e.isComposing && e.keyCode !== 229;
// key -> [{ id, name, size, state: 'up'|'ok', path, bytes }]
export const ATTACH = new Map();
const FILES_MAX = 10;
let ATTACH_N = 0;
const fileSize = (n: Loose) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`);
// a file's name as it is sent and shown: one plain line of at most 200 characters (the server's rule), else the stored file's
const attName = (p: Loose) => tLine(p.name, 200) || (p.path ? String(p.path).split('/').pop() : 'file');
export const filesWords = (n: Loose) => (n === 1 ? '1 file dropped' : `${n} files dropped`);
const CLIP_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>';
export function compoundBox(key: Loose, field: Loose, button: Loose) {
  const row = el('div', 'cb-row');
  const box = el('div', 'cbox');
  box.dataset.drop = key;
  const pills = el('div', 'pills');
  pills.innerHTML = pillsHtml(key);
  const bar = el('div', 'cbar');
  const clip = el('button');
  clip.type = 'button';
  clip.dataset.cbClip = '';
  clip.title = 'Attach files';
  clip.setAttribute('aria-label', 'Attach files');
  clip.innerHTML = CLIP_SVG;
  const chooser = el('input');
  chooser.type = 'file';
  chooser.multiple = true;
  chooser.hidden = true;
  chooser.dataset.cbFile = '';
  const hint = el('span', 'cb-hint', SEND_HINT);
  hint.title = `${MAC ? 'Cmd' : 'Ctrl'}+Enter sends; Enter adds a line`;
  bar.append(clip, chooser, hint);
  box.append(field, pills, bar);
  row.append(box, button);
  return row;
}
function pillsHtml(key: Loose) {
  return (ATTACH.get(key) || []).map((p: Loose) => {
    const name = attName(p);
    return `<span class="att-pill" data-pill-state="${escHtml(p.state)}" data-pill-id="${escHtml(p.id)}"><span class="pill-name" title="${escHtml(name)}">${escHtml(name)}</span><span class="pill-size">${escHtml(fileSize(p.size))}</span>${p.state === 'up' ? '<span class="pill-up">uploading…</span>' : ''}<button type="button" data-pill-remove aria-label="Remove ${escHtml(name)}">×</button></span>`;
  }).join('');
}
export function drawPills(key: Loose) {
  const html = pillsHtml(key);
  for (const b of document.querySelectorAll('#tl-card .cbox') as Loose) if (b.dataset.drop === key) { const ps = b.querySelector(':scope > .pills'); if (ps && ps.innerHTML !== html) ps.innerHTML = html; }
}
// why a file wasn't taken, under the box of the card showing now
function attRefused(name: Loose, why: Loose) { const e = $('e-tl'); if (e) e.textContent = `${name} wasn't attached: ${why}`; }
async function attReason(res: Loose) {
  let text = '';
  try { text = await res.text(); } catch {}
  try { const j = JSON.parse(text); if (j && typeof j.error === 'string' && j.error.trim()) return j.error; } catch {}
  return text.trim() || `the hub answered ${res.status}`;
}
async function attUpload(p: Loose, file: Loose) {
  // the pill wherever it is now; one removed meanwhile is gone, and its answer changes nothing
  const find = () => { for (const [key, list] of ATTACH) { const i = list.findIndex((x: Loose) => x.id === p.id); if (i >= 0) return { key, list, i }; } return null; };
  const done = (why: Loose, o?: Loose) => {
    const at = find();
    if (!at) return;
    if (why) { at.list.splice(at.i, 1); if (!at.list.length) ATTACH.delete(at.key); attRefused(attName(p), why); } else Object.assign(at.list[at.i], o);
    drawPills(at.key);
  };
  try {
    const res = await fetch(`upload?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file });
    if (res.status === 401) { tlReport({ action: 'upload', status: 401, files: 1 }); return void location.reload(); }
    // a refusal is the hub's (it keeps its own line too), reported for the operator; never the file's name
    if (!res.ok) { const why = await attReason(res); tlReport({ action: 'upload', status: res.status, files: 1 }); return void done(why); }
    let j: Loose = null;
    try { j = await res.json(); } catch {}
    if (j && typeof j.path === 'string') done(null, { state: 'ok', path: j.path, bytes: typeof j.size === 'number' ? j.size : file.size });
    else done(`the hub answered ${res.status}`);
  } catch { tlReport({ action: 'upload', said: 'upload', files: 1 }); done("the upload was cut off: the file may be over this machine's limit, or the hub stopped"); }
}
function addFiles(key: Loose, files: Loose) {
  if (!files.length) return;
  const e = $('e-tl');
  if (e) e.textContent = '';
  if (!ATTACH.has(key)) ATTACH.set(key, []);
  const list = ATTACH.get(key);
  for (const file of files) {
    if (list.length >= FILES_MAX) { attRefused(tLine(file.name, 200) || 'file', `at most ${FILES_MAX} files go with one message`); continue; }
    const p = { id: String(++ATTACH_N), name: file.name, size: file.size, state: 'up', path: null, bytes: null };
    list.push(p);
    attUpload(p, file);
  }
  if (!list.length) ATTACH.delete(key);
  drawPills(key);
}
// what a send takes: its files as the hub's actions take them, or why it can't send yet
export function sendable(key: Loose) {
  const list = ATTACH.get(key) || [];
  return { why: list.some((p: Loose) => p.state === 'up') ? 'Wait for the files to finish uploading.' : '', files: list.map((p: Loose) => ({ name: attName(p), path: p.path, bytes: p.bytes })) };
}
function moveAttach(from: Loose, to: Loose) {
  if (from === to || !ATTACH.has(from)) return;
  ATTACH.set(to, [...(ATTACH.get(to) || []), ...ATTACH.get(from)]);
  ATTACH.delete(from);
}
export function takeAttach(key: Loose) { const list = ATTACH.get(key) || []; ATTACH.delete(key); drawPills(key); return list; }
export function putAttach(key: Loose, list: Loose) { if (!list?.length) return; key = attKey(key); ATTACH.set(key, [...list, ...(ATTACH.get(key) || [])]); drawPills(key); }
// A first send's card is pending-N until the send resolves: then its pills go to the thread it started, or back
// to its draft if it was refused, whichever card is showing; a later refusal on pending-N finds them there too.
const ATT_MOVED = new Map();
const attKey = (key: Loose) => { for (let i = 0; ATT_MOVED.has(key) && i < 20; i++) key = ATT_MOVED.get(key); return key; };
export function resolveAttach(from: Loose, to: Loose) {
  if (!to || from === to) return;
  ATT_MOVED.set(from, to);
  moveAttach(from, to);
  drawPills(to);
}
// The field's height follows its text: one line (34 px) empty, at most 160 px (its max-height), then it scrolls.
// A hidden field (scrollHeight 0) is left: it gets its height when the card shows.
const CB_MIN = 34;
export function cbGrow(t: Loose) {
  if (!t?.scrollHeight) return;
  const kept: Loose[] = [];
  for (let x = t.parentElement; x; x = x.parentElement) if (x.scrollTop) kept.push([x, x.scrollTop]);
  t.style.height = 'auto';
  const full = t.scrollHeight, cap = parseFloat(getComputedStyle(t).maxHeight) || Infinity;
  t.style.height = `${Math.min(cap, Math.max(CB_MIN, full))}px`;
  const ov = full > cap ? 'auto' : 'hidden';
  if (t.style.overflowY !== ov) t.style.overflowY = ov;
  for (const [x, top] of kept) if (x.scrollTop !== top) x.scrollTop = top;
}
const viewOnlyHere = () => { if (!document.body.classList.contains('view-only')) return false; oaToast('View only: you can look, but not change anything'); return true; };
const boxOf = (e: Loose) => e.target?.closest?.('#tl-card .cbox[data-drop]') ?? null;
const hasFiles = (e: Loose) => [...(e.dataTransfer?.types || [])].includes('Files');
// hub.html's load-time listeners of the region, in its order; bootThreads() runs this once
export function bootCompoundBox() {
  document.addEventListener('click', (e: Loose) => {
    const x = e.target.closest?.('#tl-card [data-pill-remove]');
    if (x) {
      const key = x.closest('.cbox')?.dataset.drop, id = x.closest('.att-pill')?.dataset.pillId;
      const left = (ATTACH.get(key) || []).filter((p: Loose) => p.id !== id);
      if (left.length) ATTACH.set(key, left); else ATTACH.delete(key);
      return void drawPills(key);
    }
    if (e.target.closest?.('#tl-card [data-cb-clip]')) e.target.closest('.cbox').querySelector('input[data-cb-file]')?.click();
  });
  document.addEventListener('change', (e: Loose) => {
    const f = e.target;
    if (!f.matches?.('#tl-card .cbox input[data-cb-file]')) return;
    addFiles(f.closest('.cbox').dataset.drop, [...(f.files || [])]);
    f.value = '';
  });
  // Over the box a drag of files is taken; anywhere else the hub's own window listeners refuse it (#drop-hint),
  // and they leave the box alone (dropOnBox).
  for (const kind of ['dragenter', 'dragover']) {
    document.addEventListener(kind, (e: Loose) => {
      const b = boxOf(e);
      if (!b || !hasFiles(e)) return;
      e.preventDefault();
      b.classList.add('drop-over');
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
  }
  document.addEventListener('dragleave', (e: Loose) => { const b = boxOf(e); if (b && !b.contains(e.relatedTarget)) b.classList.remove('drop-over'); });
  document.addEventListener('drop', (e: Loose) => {
    for (const b of document.querySelectorAll('#tl-card .cbox.drop-over')) b.classList.remove('drop-over');
    const b = boxOf(e);
    if (!b || !hasFiles(e)) return;
    e.preventDefault();
    if (!viewOnlyHere()) addFiles(b.dataset.drop, [...(e.dataTransfer.files || [])]);
  });
  // a paste that carries files, in the box, attaches them; any other paste is the browser's
  document.addEventListener('paste', (e: Loose) => {
    const b = boxOf(e);
    const files = [...(e.clipboardData?.files || [])];
    if (!b || !files.length) return;
    e.preventDefault();
    if (!viewOnlyHere()) addFiles(b.dataset.drop, files);
  });
  document.addEventListener('input', (e: Loose) => { if (e.target.id === 'tl-c-text') cbGrow(e.target); });
}
/* hub-compound-box end */
