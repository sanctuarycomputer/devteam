// kit-1001: the chips of the files sent, under a turn's words or an answer (index.html's attachments lines), as
// index.html has them, with types and exports.
import { fileIcon, fileSize, fileUrl, isImageName } from '../../lib/attachments-files';
import { fileChipHtml, fileChipsHtml } from '../../shared/ui/file-chip';
// `Loose` is `any`: a file row as the server sends it, untyped in index.html.
type Loose = any;

// a download chip found swept (HEAD 404), by its URL, so a redraw of the turn keeps it saying so
export const FILES_GONE = new Set<Loose>();
export function chipsHtml(files: Loose) {
  if (!Array.isArray(files) || !files.length) return '';
  return fileChipsHtml({ html: files.map((f) => {
    const name = String(f?.name ?? ''), url = fileUrl(f?.path), stored = String(f?.path ?? '').split('/').pop();
    const image = !!url && isImageName(stored);
    const icon = image ? 'icon-image' : fileIcon(name), size = fileSize(Number.isFinite(f?.bytes) ? f.bytes : 0);
    if (!url) return fileChipHtml({ name, icon, size });
    if (image) return fileChipHtml({ name, icon, size, href: url, image: true });
    const gone = FILES_GONE.has(url);
    return fileChipHtml({ name, icon, size, href: url, gone });
  }).join('') });
}
export const chipsGone = (href: Loose) => {
  FILES_GONE.add(href);
  for (const a of document.querySelectorAll('a.file-chip') as Loose) {
    if (a.getAttribute('href') !== href || a.classList.contains('gone')) continue;
    a.classList.add('gone');
    a.insertAdjacentHTML('beforeend', '<span class="chip-gone">gone</span>');
  }
};
