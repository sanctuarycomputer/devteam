// A small menu the page places (hub-shell.css's menu-pop rules, moved here unchanged: a card's ⋯ menu, a
// person's ⋯ menu): a box of menu items, fixed where the page puts it. menuPopHtml is its string form, for the
// views that build nodes from HTML strings: the same div, its data values escaped with the shell's map, html
// written as given.
import type { ReactNode } from 'react';
import './menu-pop.css';

export type MenuPopProps = {
  className?: string;
  role?: string;
  data?: Record<string, string>;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const at = (name: string, v: string | number | boolean | null | undefined): string => (v === undefined || v === null ? '' : ` ${name}="${esc(v)}"`);
const dataHtml = (data?: Record<string, string>): string => Object.entries(data ?? {}).map(([k, v]) => at(`data-${k}`, v)).join('');

// the class list, one for both forms
const menuPopClass = (className?: string): string => ['menu-pop', className ?? ''].filter(Boolean).join(' ');

export default function MenuPop({ className, role, data, children }: MenuPopProps) {
  const dataAttrs = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]));
  return (
    <div className={menuPopClass(className)} {...dataAttrs} role={role}>
      {children}
    </div>
  );
}

// class, data-*, role: the order the hub's menus are built in (el, then dataset, then role)
export function menuPopHtml({ className, role, data, html }: Omit<MenuPopProps, 'children'> & { html?: string }): string {
  return `<div class="${esc(menuPopClass(className))}"${dataHtml(data)}${at('role', role)}>${html ?? ''}</div>`;
}
