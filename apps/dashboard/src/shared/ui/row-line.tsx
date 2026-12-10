// A row of a list (layout.css: .rowline, .rowline .t): what the view puts in it (a dot, span.t, span.r),
// in one line. One that opens a record carries data-open, tabindex 0 and role link; one with href is a link
// (an a in place of the div). rowLineHtml is its string form, for the views that write HTML strings: the same
// element, its text props escaped with the shell's map, html written as given.
import type { KeyboardEventHandler, MouseEventHandler, ReactNode } from 'react';

export type RowLineProps = {
  className?: string;
  href?: string;
  tabIndex?: number;
  role?: 'link' | 'button';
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
const rowLineClass = (className?: string): string => ['rowline', className ?? ''].filter(Boolean).join(' ');

export default function RowLine({ className, href, tabIndex, role, data, onClick, onKeyDown, children }: RowLineProps) {
  const dataAttrs = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]));
  if (href !== undefined) {
    return (
      <a className={rowLineClass(className)} href={href} {...dataAttrs} tabIndex={tabIndex} role={role} onClick={onClick} onKeyDown={onKeyDown}>
        {children}
      </a>
    );
  }
  return (
    <div className={rowLineClass(className)} {...dataAttrs} tabIndex={tabIndex} role={role} onClick={onClick} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}

// class, href, data-*, tabindex, role: the order the views' templates write
export function rowLineHtml({ className, href, tabIndex, role, data, html }: Omit<RowLineProps, 'onClick' | 'onKeyDown' | 'children'> & { html?: string }): string {
  const tag = href === undefined ? 'div' : 'a';
  return `<${tag} class="${esc(rowLineClass(className))}"${at('href', href)}${dataHtml(data)}${at('tabindex', tabIndex)}${at('role', role)}>${html ?? ''}</${tag}>`;
}
