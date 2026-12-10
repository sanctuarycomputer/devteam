// A loading state, as today's markup writes it (shell.css css-base: .loading): what is on its way, until it
// comes; beside empty, which says nothing is there. loadingHtml is its string form: the same p, its id escaped
// with the shell's map, html written as given.
import type { ReactNode } from 'react';

export type LoadingProps = {
  id?: string;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export default function Loading({ id, children }: LoadingProps) {
  return <p className="loading" id={id}>{children}</p>;
}

export function loadingHtml({ id, html }: Omit<LoadingProps, 'children'> & { html?: string }): string {
  return `<p class="loading"${id === undefined || id === null ? '' : ` id="${esc(id)}"`}>${html ?? ''}</p>`;
}
