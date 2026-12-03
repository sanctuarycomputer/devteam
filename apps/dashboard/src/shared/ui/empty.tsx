// An empty state, as empty() writes it (shell.css css-base: .empty): what would fill it, so an empty
// section reads as "nothing yet", not "broken". emptyHtml is its string form: the same p, html written as
// given (the views' words may hold markup, as empty()'s do).
import type { ReactNode } from 'react';

export type EmptyProps = {
  children?: ReactNode;
};

export default function Empty({ children }: EmptyProps) {
  return <p className="empty">{children}</p>;
}

export function emptyHtml({ html }: { html?: string }): string {
  return `<p class="empty">${html ?? ''}</p>`;
}
