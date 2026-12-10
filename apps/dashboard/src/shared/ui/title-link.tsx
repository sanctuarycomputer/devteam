// A record's title as a link (shell.css css-common, css-chrome: .card a.title-link): to its peek or page.
// titleLinkHtml is its string form, for the views that write HTML strings: its href escaped with the shell's
// map, html written as given.
import type { ReactNode } from 'react';

export type TitleLinkProps = {
  href: string;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export default function TitleLink({ href, children }: TitleLinkProps) {
  return <a className="title-link" href={href}>{children}</a>;
}

export function titleLinkHtml({ href, html }: Omit<TitleLinkProps, 'children'> & { html?: string }): string {
  return `<a class="title-link" href="${esc(href)}">${html ?? ''}</a>`;
}
