// A limit's stepper (stepper.css, moved from the settings view): Fewer, the value, More, each button naming
// its setting in data-k; the view binds them. stepperHtml is its string form, limitControl's stepper bytes
// exactly: the setting escaped with the shell's map, html (the value) written as given.
import type { ReactNode } from 'react';
import Button, { buttonHtml } from './button';
import './stepper.css';

export type StepperProps = {
  setting: string;
  value: ReactNode;
  disabled?: boolean;
};

// the stepper's class and its two buttons' props, one for both forms
const STEPPER = 'stepper';
const steps = (setting: string, disabled?: boolean) => [
  { type: 'button' as const, kind: 'ghost' as const, data: { 'limit-step': '-1', k: setting }, label: 'Fewer', disabled, mark: '−' },
  { type: 'button' as const, kind: 'ghost' as const, data: { 'limit-step': '1', k: setting }, label: 'More', disabled, mark: '+' },
];

export default function Stepper({ setting, value, disabled }: StepperProps) {
  const [less, more] = steps(setting, disabled);
  return (
    <span className={STEPPER}>
      <Button type={less.type} kind={less.kind} data={less.data} label={less.label} disabled={less.disabled}>{less.mark}</Button>
      <b>{value}</b>
      <Button type={more.type} kind={more.kind} data={more.data} label={more.label} disabled={more.disabled}>{more.mark}</Button>
    </span>
  );
}

// <span class="stepper"><button type="button" class="ghost" data-limit-step="-1" data-k="KEY" aria-label="Fewer"[ disabled]>−</button><b>HTML</b><button … data-limit-step="1" … aria-label="More"[ disabled]>+</button></span>
export function stepperHtml({ setting, html, disabled }: Omit<StepperProps, 'value'> & { html?: string }): string {
  const [less, more] = steps(setting, disabled).map(({ mark, ...b }) => buttonHtml({ ...b, html: mark }));
  return `<span class="${STEPPER}">${less}<b>${html ?? ''}</b>${more}</span>`;
}
