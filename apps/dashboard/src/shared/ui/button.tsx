// A button, as today's markup writes one (shell.css css-common: button, button.ghost; css-chrome: .icon-btn).
// Solid by default (no class); ghost; icon-btn for an icon alone. An attribute whose prop isn't given isn't
// written: most of today's buttons have no type. haspopup and expanded: a button that opens a menu or a list.
// buttonHtml is its string form, for the views that write HTML strings: the same button, its text props
// escaped with the shell's map, html written as given.
import type { MouseEventHandler, ReactNode } from 'react';

export type ButtonProps = {
  kind?: 'solid' | 'ghost';
  icon?: boolean;
  type?: 'button' | 'submit';
  id?: string;
  title?: string;
  label?: string;
  hidden?: boolean;
  className?: string;
  role?: string;
  pressed?: boolean;
  haspopup?: 'menu' | 'listbox';
  expanded?: boolean;
  disabled?: boolean;
  tabIndex?: number;
  data?: Record<string, string>;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  children?: ReactNode;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const at = (name: string, v: string | number | boolean | null | undefined): string => (v === undefined || v === null ? '' : ` ${name}="${esc(v)}"`);
const dataHtml = (data?: Record<string, string>): string => Object.entries(data ?? {}).map(([k, v]) => at(`data-${k}`, v)).join('');

// the class list, one for both forms ('' for none: no class attribute)
const buttonClass = (kind: ButtonProps['kind'], icon: boolean, className?: string): string => [kind === 'ghost' ? 'ghost' : '', icon ? 'icon-btn' : '', className ?? ''].filter(Boolean).join(' ');

export default function Button({ kind = 'solid', icon = false, type, id, title, label, hidden, className, role, pressed, haspopup, expanded, disabled, tabIndex, data, onClick, children }: ButtonProps) {
  const cls = buttonClass(kind, icon, className);
  const dataAttrs = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]));
  return (
    <button type={type} id={id} title={title} aria-label={label} hidden={hidden} className={cls || undefined} role={role} aria-haspopup={haspopup} aria-expanded={expanded} aria-pressed={pressed} disabled={disabled} tabIndex={tabIndex} {...dataAttrs} onClick={onClick}>
      {children}
    </button>
  );
}

// type, class, id, role, data-*, aria-haspopup, aria-expanded, aria-pressed, aria-label, title, tabindex,
// hidden, disabled: the order the views' templates write
export function buttonHtml({ kind = 'solid', icon = false, type, id, title, label, hidden, className, role, pressed, haspopup, expanded, disabled, tabIndex, data, html }: Omit<ButtonProps, 'onClick' | 'children'> & { html?: string }): string {
  const cls = buttonClass(kind, icon, className);
  return `<button${at('type', type)}${cls ? at('class', cls) : ''}${at('id', id)}${at('role', role)}${dataHtml(data)}${at('aria-haspopup', haspopup)}${at('aria-expanded', expanded)}${at('aria-pressed', pressed)}${at('aria-label', label)}${at('title', title)}${at('tabindex', tabIndex)}${hidden ? ' hidden' : ''}${disabled ? ' disabled' : ''}>${html ?? ''}</button>`;
}
