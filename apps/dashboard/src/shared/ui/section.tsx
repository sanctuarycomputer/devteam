// A labelled section of a page (layout.css: .sec, .sec .lbl): its label, then its body, as the view writes
// it (a div.sec-b, or rows). A section element, or a div as the settings groups are. sectionHtml is its
// string form, for the views that write HTML strings: its label escaped with the shell's map, html (the body,
// its div.sec-b included) written as given.
import type { ReactNode } from 'react';

export type SectionProps = {
  label: ReactNode;
  as?: 'section' | 'div';
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export default function Section({ label, as = 'section', children }: SectionProps) {
  const Tag = as;
  return (
    <Tag className="sec">
      <div className="lbl">{label}</div>
      {children}
    </Tag>
  );
}

export function sectionHtml({ label, as = 'section', html }: { label: string; as?: SectionProps['as']; html?: string }): string {
  const tag = as === 'div' ? 'div' : 'section';
  return `<${tag} class="sec"><div class="lbl">${esc(label)}</div>${html ?? ''}</${tag}>`;
}
