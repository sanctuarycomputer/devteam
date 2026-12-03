// A gate's result (shell.css css-misc: .gate-dot.ok, .fail, .flaky): its mark, coloured. gateDotHtml is its
// string form, for the views that write HTML strings: the same span, its state escaped with the shell's map.
export type GateDotProps = {
  state: 'ok' | 'fail' | 'flaky';
};

const MARK = { ok: '✓', fail: '✗', flaky: '≈' } as const;

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// the class list, one for both forms
const gateDotClass = (state: string): string => `gate-dot ${state}`;

export default function GateDot({ state }: GateDotProps) {
  return <span className={gateDotClass(state)}>{MARK[state]}</span>;
}

export function gateDotHtml({ state }: GateDotProps): string {
  return `<span class="${esc(gateDotClass(state))}">${MARK[state] ?? ''}</span>`;
}
