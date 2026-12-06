// A section of a peek, as psect writes it (shell.css css-misc: .psect, .psect-body; layout.css: .card,
// .card-head, .grow): a card with its title in the head's grow, then its body. peekSectionHtml is its string
// form, psect's bytes exactly (a goal's peek adds its data-gp as data; Upkeep's Jobs section reads the bytes
// after the title's span): its title escaped with the shell's map, html written as given.
import type { ReactNode } from 'react';
import Card, { cardHtml } from './card';
import CardHead from './card-head';

export type PeekSectionProps = {
  title: ReactNode;
  data?: Record<string, string>;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// the card's own class, one for both forms
const PSECT = 'psect';

export default function PeekSection({ title, data, children }: PeekSectionProps) {
  return (
    <Card className={PSECT} data={data}>
      <CardHead extra={title} />
      <div className="psect-body">{children}</div>
    </Card>
  );
}

// <div class="card psect"[ data-k="v"]><div class="card-head"><span class="grow">TITLE</span></div><div class="psect-body">HTML</div></div>
export function peekSectionHtml({ title, data, html }: { title: string; data?: Record<string, string>; html?: string }): string {
  return cardHtml({ className: PSECT, data, html: `<div class="card-head"><span class="grow">${esc(title)}</span></div><div class="psect-body">${html ?? ''}</div>` });
}
