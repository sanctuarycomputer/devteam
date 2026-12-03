// A file dropped into a box (attachment-pill.css, moved from the attachments view): its icon, name and size,
// "uploading…" while it uploads, its remove button, and why when the upload was refused. attachmentPillHtml is
// its string form, pillsHtml's bytes exactly (the pills' redraw compares them with innerHTML): its text props
// escaped with the shell's map.
import type { MouseEventHandler } from 'react';
import './attachment-pill.css';

export type AttachmentPillProps = {
  state: 'up' | 'ok' | 'refused';
  id: string;
  name: string;
  icon: string;
  size: string;
  why?: string;
  onRemove?: MouseEventHandler<HTMLButtonElement>;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// the class list, one for both forms
const pillClass = (state: AttachmentPillProps['state']): string => ['att-pill', state === 'refused' ? 'refused' : ''].filter(Boolean).join(' ');

export default function AttachmentPill({ state, id, name, icon, size, why, onRemove }: AttachmentPillProps) {
  return (
    <span className={pillClass(state)} data-pill-state={state} data-pill-id={id}>
      <i className={icon} aria-hidden="true"></i>
      <span className="pill-name" title={name}>{name}</span>
      <span className="pill-size">{size}</span>
      {state === 'up' ? <span className="pill-up">uploading…</span> : null}
      <button type="button" data-pill-remove="" aria-label={`Remove ${name}`} onClick={onRemove}>×</button>
      {state === 'refused' ? <span className="pill-why">{why}</span> : null}
    </span>
  );
}

export function attachmentPillHtml({ state, id, name, icon, size, why }: Omit<AttachmentPillProps, 'onRemove'>): string {
  return `<span class="${esc(pillClass(state))}" data-pill-state="${esc(state)}" data-pill-id="${esc(id)}"><i class="${esc(icon)}" aria-hidden="true"></i><span class="pill-name" title="${esc(name)}">${esc(name)}</span><span class="pill-size">${esc(size)}</span>${state === 'up' ? '<span class="pill-up">uploading…</span>' : ''}<button type="button" data-pill-remove aria-label="Remove ${esc(name)}">×</button>${state === 'refused' ? `<span class="pill-why">${esc(why)}</span>` : ''}</span>`;
}
