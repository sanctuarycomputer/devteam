// A box that takes dropped files (drop-box.css, moved from the attachments view): the field, then its pills
// under it, inside one border; the view finds it by data-drop. dropBoxHtml is its string form, dropBox's bytes
// exactly: the key escaped with the shell's map, the field and the pills written as given.
import type { ReactNode } from 'react';
import './drop-box.css';

export type DropBoxProps = {
  dropKey: string;
  field: ReactNode;
  pills?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export default function DropBox({ dropKey, field, pills }: DropBoxProps) {
  return <div className="dropbox" data-drop={dropKey}>{field}<div className="pills">{pills}</div></div>;
}

export function dropBoxHtml({ dropKey, field, pills }: { dropKey: string; field: string; pills?: string }): string {
  return `<div class="dropbox" data-drop="${esc(dropKey)}">${field ?? ''}<div class="pills">${pills ?? ''}</div></div>`;
}
