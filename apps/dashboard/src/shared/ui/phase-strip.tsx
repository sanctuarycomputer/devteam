// How long each phase took, as one bar (shell.css css-misc: .phase-strip): the view's segments, each a span
// with its width, read out by its label. phaseStripHtml is its string form, for the views that write HTML
// strings: the same div, its label escaped with the shell's map, html (the segments) written as given.
import type { ReactNode } from 'react';

export type PhaseStripProps = {
  label: string;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export default function PhaseStrip({ label, children }: PhaseStripProps) {
  return <div className="phase-strip" role="img" aria-label={label}>{children}</div>;
}

export function phaseStripHtml({ label, html }: Omit<PhaseStripProps, 'children'> & { html?: string }): string {
  return `<div class="phase-strip" role="img" aria-label="${esc(label)}">${html ?? ''}</div>`;
}
