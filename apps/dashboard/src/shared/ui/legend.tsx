// A chart's legend (legend.css, moved from the board view): one span per series, its line drawn by an i. A
// view's own class (phase-legend) comes in className. legendHtml is its string form, for the views that write
// HTML strings: the same div, its text props escaped with the shell's map, html written as given.
import type { ReactNode } from 'react';
import './legend.css';

export type LegendProps = {
  id?: string;
  className?: string;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// the class list, one for both forms
const legendClass = (className?: string): string => ['legend', className ?? ''].filter(Boolean).join(' ');

export default function Legend({ id, className, children }: LegendProps) {
  return <div className={legendClass(className)} id={id}>{children}</div>;
}

// class, id: the order the views' templates write
export function legendHtml({ id, className, html }: Omit<LegendProps, 'children'> & { html?: string }): string {
  return `<div class="${esc(legendClass(className))}"${id === undefined || id === null ? '' : ` id="${esc(id)}"`}>${html ?? ''}</div>`;
}
