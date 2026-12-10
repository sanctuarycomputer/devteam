// A segmented control: a role=group of buttons, one pressed (layout.css: .seg; shell.css css-misc: .seg2,
// the compact one of a hold bar or a view bar). Its buttons are Buttons with pressed. segmentedHtml is its
// string form, for the views that write HTML strings: its label escaped with the shell's map, html (the
// buttons) written as given.
import type { ReactNode } from 'react';

export type SegmentedProps = {
  label: string;
  compact?: boolean;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// the class, one for both forms
const segClass = (compact: boolean): string => (compact ? 'seg2' : 'seg');

export default function Segmented({ label, compact = false, children }: SegmentedProps) {
  return <span className={segClass(compact)} role="group" aria-label={label}>{children}</span>;
}

export function segmentedHtml({ label, compact = false, html }: Omit<SegmentedProps, 'children'> & { html?: string }): string {
  return `<span class="${segClass(compact)}" role="group" aria-label="${esc(label)}">${html ?? ''}</span>`;
}
