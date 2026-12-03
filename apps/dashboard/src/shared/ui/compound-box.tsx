// The one box every owner text field is drawn in (compound-box.css, moved from the attachments view): one
// border holding the field, the pills when it takes files, and a bar with the paperclip and the send key's
// hint; the field's main button outside it, to its right. A box that takes files is a drop box too (data-drop);
// a secret's is marked data-cb-secret and takes no files. The view passes what it reads from the page: the
// pills, and the hint and its title for the platform. compoundBoxHtml is its string form, compoundBox's bytes
// exactly: its text props escaped with the shell's map, the field, the button and the pills written as given.
import type { ReactNode } from 'react';
import Button, { buttonHtml } from './button';
import './compound-box.css';

export type CompoundBoxProps = {
  dropKey?: string;
  field: ReactNode;
  button?: ReactNode;
  take?: boolean;
  secret?: 'text' | 'file' | null;
  pills?: ReactNode;
  hint: string;
  hintTitle: string;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// the paperclip's props (none when the box takes no file), one for both forms
const clipOf = (dropKey: string, take: boolean, secret: CompoundBoxProps['secret']) => (take || secret ? { type: 'button' as const, kind: 'ghost' as const, icon: true, data: { 'cb-clip': dropKey || secret || 'files' }, label: 'Attach files', title: 'Attach files' } : null);
const CLIP_ICON = '<i class="icon-paperclip" aria-hidden="true"></i>';

export default function CompoundBox({ dropKey = '', field, button, take = false, secret = null, pills, hint, hintTitle }: CompoundBoxProps) {
  const clip = clipOf(dropKey, take, secret);
  return (
    <div className="cb-row">
      <div className="dropbox cbox" data-drop={take ? dropKey : undefined} data-cb-secret={secret || undefined}>
        {field}
        {take ? <div className="pills">{pills}</div> : null}
        <div className="cbar">
          {clip ? <Button {...clip}><i className="icon-paperclip" aria-hidden="true"></i></Button> : null}
          {take ? <input type="file" multiple hidden data-cb-file="" /> : secret === 'text' ? <input type="file" hidden data-cb-file="" /> : null}
          <span className="cb-hint" title={hintTitle}>{hint}</span>
        </div>
      </div>
      {button}
    </div>
  );
}

export function compoundBoxHtml({ dropKey = '', field, button, take = false, secret = null, pills, hint, hintTitle }: { dropKey?: string; field: string; button?: string; take?: boolean; secret?: 'text' | 'file' | null; pills?: string; hint: string; hintTitle: string }): string {
  const clip = clipOf(dropKey, take, secret);
  const chooser = take ? '<input type="file" multiple hidden data-cb-file>' : secret === 'text' ? '<input type="file" hidden data-cb-file>' : '';
  return `<div class="cb-row"><div class="dropbox cbox"${take ? ` data-drop="${esc(dropKey)}"` : ''}${secret ? ` data-cb-secret="${esc(secret)}"` : ''}>${field ?? ''}${take ? `<div class="pills">${pills ?? ''}</div>` : ''}<div class="cbar">${clip ? buttonHtml({ ...clip, html: CLIP_ICON }) : ''}${chooser}<span class="cb-hint" title="${esc(hintTitle)}">${esc(hint)}</span></div></div>${button ?? ''}</div>`;
}
