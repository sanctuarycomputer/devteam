// A region fenced from the shell's layout rules (layout.css: every rule stops at .no-shell): the review page,
// the viewer, the thread layer and a peek's page markup. A div by default; a section or an aside in as.
// noShellHtml is its string form, for the views that write HTML strings: the same element, its text props
// escaped with the shell's map, html written as given.
import type { ReactNode } from 'react';

export type NoShellProps = {
  as?: 'div' | 'section' | 'aside';
  id?: string;
  role?: string;
  label?: string;
  labelledBy?: string;
  modal?: boolean;
  hidden?: boolean;
  className?: string;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const at = (name: string, v: string | number | boolean | null | undefined): string => (v === undefined || v === null ? '' : ` ${name}="${esc(v)}"`);

// the class list, one for both forms
const noShellClass = (className?: string): string => ['no-shell', className ?? ''].filter(Boolean).join(' ');

export default function NoShell({ as = 'div', id, role, label, labelledBy, modal, hidden, className, children }: NoShellProps) {
  const Tag = as;
  return <Tag id={id} className={noShellClass(className)} role={role} aria-modal={modal} aria-labelledby={labelledBy} aria-label={label} hidden={hidden}>{children}</Tag>;
}

// id, class, role, aria-modal, aria-labelledby, aria-label, hidden: the order the views' markup writes
export function noShellHtml({ as = 'div', id, role, label, labelledBy, modal, hidden, className, html }: Omit<NoShellProps, 'children'> & { html?: string }): string {
  return `<${as}${at('id', id)} class="${esc(noShellClass(className))}"${at('role', role)}${at('aria-modal', modal)}${at('aria-labelledby', labelledBy)}${at('aria-label', label)}${hidden ? ' hidden' : ''}>${html ?? ''}</${as}>`;
}
