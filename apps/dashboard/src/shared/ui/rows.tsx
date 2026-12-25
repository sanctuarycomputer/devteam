// A list of rows (layout.css: .rows): row lines one under another. rowsHtml is its string form: the same div,
// its class escaped with the shell's map, html written as given.
import type { ReactNode } from 'react';

export type RowsProps = {
  className?: string;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// the class list, one for both forms
const rowsClass = (className?: string): string => ['rows', className ?? ''].filter(Boolean).join(' ');

export default function Rows({ className, children }: RowsProps) {
  return <div className={rowsClass(className)}>{children}</div>;
}

export function rowsHtml({ className, html }: Omit<RowsProps, 'children'> & { html?: string }): string {
  return `<div class="${esc(rowsClass(className))}">${html ?? ''}</div>`;
}
