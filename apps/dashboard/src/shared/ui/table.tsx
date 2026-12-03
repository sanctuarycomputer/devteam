// A plain table in its scroll box (shell.css css-common: .scroll, table, th, td; css-misc: .nums,
// .gates-table): its head row of th, then the rows the view writes (a tr each, its cells as the view has
// them). Today's markup puts the rows straight in the table and the HTML parser wraps them all in one
// tbody; this writes that tbody, so the DOM is the same. tableHtml is its string form, for the views that
// write HTML strings: today's bytes (no tbody: the parser adds it), its kind and data values escaped with the
// shell's map, each head cell and html written as given (markup).
import type { ReactNode } from 'react';

export type TableProps = {
  kind: 'nums' | 'gates-table';
  head: ReactNode[];
  data?: Record<string, string>;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const dataHtml = (data?: Record<string, string>): string => Object.entries(data ?? {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');

export default function Table({ kind, head, data, children }: TableProps) {
  const dataAttrs = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]));
  return (
    <div className="scroll">
      <table className={kind} {...dataAttrs}>
        <tbody>
          <tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr>
          {children}
        </tbody>
      </table>
    </div>
  );
}

export function tableHtml({ kind, head, data, html }: { kind: TableProps['kind']; head: string[]; data?: Record<string, string>; html?: string }): string {
  return `<div class="scroll"><table class="${esc(kind)}"${dataHtml(data)}><tr>${head.map((h) => `<th>${h ?? ''}</th>`).join('')}</tr>${html ?? ''}</table></div>`;
}
