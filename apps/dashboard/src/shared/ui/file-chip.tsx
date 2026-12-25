// A file sent with a turn or an answer (file-chip.css, moved from the attachments view): its icon, name and
// size. A link that downloads it; a button that opens an image; a span when the file has no address; a link
// marked gone once the file was swept. fileChipHtml is its string form, chipsHtml's bytes exactly: its text
// props escaped with the shell's map; fileChipsHtml is chipsHtml's row around them.
import './file-chip.css';

export type FileChipProps = {
  name: string;
  icon: string;
  size: string;
  href?: string;
  image?: boolean;
  gone?: boolean;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// the class list, one for both forms (gone: a link's only)
const chipClass = (gone?: boolean): string => ['file-chip', gone ? 'gone' : ''].filter(Boolean).join(' ');

export default function FileChip({ name, icon, size, href, image, gone }: FileChipProps) {
  const inner = <><i className={icon} aria-hidden="true"></i><span className="chip-name">{name}</span><span className="chip-size">{size}</span></>;
  if (!href) return <span className={chipClass()} title={name}>{inner}</span>;
  if (image) return <button type="button" className={chipClass()} data-file-open={href} data-file-name={name} title={name}>{inner}</button>;
  return <a className={chipClass(gone)} href={href} download={name} title={name}>{inner}{gone ? <span className="chip-gone">gone</span> : null}</a>;
}

export function fileChipHtml({ name, icon, size, href, image, gone }: FileChipProps): string {
  const inner = `<i class="${esc(icon)}" aria-hidden="true"></i><span class="chip-name">${esc(name)}</span><span class="chip-size">${esc(size)}</span>`;
  if (!href) return `<span class="${chipClass()}" title="${esc(name)}">${inner}</span>`;
  if (image) return `<button type="button" class="${chipClass()}" data-file-open="${esc(href)}" data-file-name="${esc(name)}" title="${esc(name)}">${inner}</button>`;
  return `<a class="${esc(chipClass(gone))}" href="${esc(href)}" download="${esc(name)}" title="${esc(name)}">${inner}${gone ? '<span class="chip-gone">gone</span>' : ''}</a>`;
}

// the row the chips sit in, as chipsHtml writes it
export function fileChipsHtml({ html }: { html?: string }): string {
  return `<div class="file-chips">${html ?? ''}</div>`;
}
