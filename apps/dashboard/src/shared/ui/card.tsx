// A card (layout.css: .card, .card.small, .card.flush; shell.css css-common: .card[data-open]). A grid span
// (c6) or a view's own class comes in className. cardHtml is its string form, for the views that write HTML
// strings: the same div, its text props escaped with the shell's map, html written as given.
import type { KeyboardEventHandler, MouseEventHandler, ReactNode } from 'react';

export type CardProps = {
  small?: boolean;
  flush?: boolean;
  id?: string;
  title?: string;
  hidden?: boolean;
  className?: string;
  role?: string;
  label?: string;
  tabIndex?: number;
  data?: Record<string, string>;
  onClick?: MouseEventHandler<HTMLElement>;
  onKeyDown?: KeyboardEventHandler<HTMLElement>;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const at = (name: string, v: string | number | boolean | null | undefined): string => (v === undefined || v === null ? '' : ` ${name}="${esc(v)}"`);
const dataHtml = (data?: Record<string, string>): string => Object.entries(data ?? {}).map(([k, v]) => at(`data-${k}`, v)).join('');

// the class list, one for both forms
const cardClass = (small: boolean, flush: boolean, className?: string): string => ['card', small ? 'small' : '', flush ? 'flush' : '', className ?? ''].filter(Boolean).join(' ');

export default function Card({ small = false, flush = false, id, title, hidden, className, role, label, tabIndex, data, onClick, onKeyDown, children }: CardProps) {
  const dataAttrs = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]));
  return (
    <div className={cardClass(small, flush, className)} id={id} title={title} hidden={hidden} role={role} aria-label={label} tabIndex={tabIndex} {...dataAttrs} onClick={onClick} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}

// class, id, data-*, role, tabindex, aria-label, title, hidden: the order the views' templates write
export function cardHtml({ small = false, flush = false, id, title, hidden, className, role, label, tabIndex, data, html }: Omit<CardProps, 'onClick' | 'onKeyDown' | 'children'> & { html?: string }): string {
  return `<div class="${esc(cardClass(small, flush, className))}"${at('id', id)}${dataHtml(data)}${at('role', role)}${at('tabindex', tabIndex)}${at('aria-label', label)}${at('title', title)}${hidden ? ' hidden' : ''}>${html ?? ''}</div>`;
}
