// A badge: a tint of a status colour, the word always in it (shell.css css-common: .badge and its tones).
// badgeHtml is its string form, for the views that write HTML strings: the same span, its text props escaped
// with the shell's map, html written as given.
import type { ReactNode } from 'react';

export type BadgeProps = {
  tone?: 'high' | 'critical' | 'important' | 'medium' | 'minor' | 'low' | 'good';
  id?: string;
  title?: string;
  hidden?: boolean;
  className?: string;
  data?: Record<string, string>;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const at = (name: string, v: string | number | boolean | null | undefined): string => (v === undefined || v === null ? '' : ` ${name}="${esc(v)}"`);
const dataHtml = (data?: Record<string, string>): string => Object.entries(data ?? {}).map(([k, v]) => at(`data-${k}`, v)).join('');

// the class list, one for both forms
const badgeClass = (tone?: string, className?: string): string => ['badge', tone ?? '', className ?? ''].filter(Boolean).join(' ');

export default function Badge({ tone, id, title, hidden, className, data, children }: BadgeProps) {
  const dataAttrs = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]));
  return (
    <span className={badgeClass(tone, className)} id={id} title={title} hidden={hidden} {...dataAttrs}>
      {children}
    </span>
  );
}

// class, id, title, data-*, hidden: the order the views' templates write
export function badgeHtml({ tone, id, title, hidden, className, data, html }: Omit<BadgeProps, 'children'> & { html?: string }): string {
  return `<span class="${esc(badgeClass(tone, className))}"${at('id', id)}${at('title', title)}${dataHtml(data)}${hidden ? ' hidden' : ''}>${html ?? ''}</span>`;
}
