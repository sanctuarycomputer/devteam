// The properties table, as props() writes it (layout.css: .props): per row a dt (with its tip as title,
// focusable, when it has one) and a dd. propsTableHtml is its string form, for the views that write HTML
// strings: each row's label and tip escaped with the shell's map, its value markup written as given.
import { Fragment, type ReactNode } from 'react';

export type PropsTableProps = {
  rows: [string, ReactNode, string?][];
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export default function PropsTable({ rows }: PropsTableProps) {
  return (
    <dl className="props">
      {rows.map(([k, v, tip], i) => (
        <Fragment key={i}>
          <dt title={tip ? tip : undefined} tabIndex={tip ? 0 : undefined}>{k}</dt>
          <dd>{v ?? ''}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

export function propsTableHtml({ rows }: { rows: [string, string | null, string?][] }): string {
  return `<dl class="props">${rows.map(([k, v, tip]) => `<dt${tip ? ` title="${esc(tip)}" tabindex="0"` : ''}>${esc(k)}</dt><dd>${v ?? ''}</dd>`).join('')}</dl>`;
}
