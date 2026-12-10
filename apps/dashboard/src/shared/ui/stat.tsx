// A stat tile (shell.css css-common: .stat, .stat span, .stat b): its label, its figure and, on some
// pages, a line under it, as the view writes them. A grid span (c3) comes in className, written before stat,
// as Overview's tiles write it. statHtml is its string form, for the views that write HTML strings: its text
// props escaped with the shell's map, html written as given.
import type { ReactNode } from 'react';

export type StatProps = {
  className?: string;
  title?: string;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// the class list, one for both forms
const statClass = (className?: string): string => [className ?? '', 'stat'].filter(Boolean).join(' ');

export default function Stat({ className, title, children }: StatProps) {
  return <div className={statClass(className)} title={title}>{children}</div>;
}

export function statHtml({ className, title, html }: Omit<StatProps, 'children'> & { html?: string }): string {
  return `<div class="${esc(statClass(className))}"${title === undefined || title === null ? '' : ` title="${esc(title)}"`}>${html ?? ''}</div>`;
}
