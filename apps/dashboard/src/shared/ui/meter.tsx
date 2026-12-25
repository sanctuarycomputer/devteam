// A progress meter (meter.css, moved from the board view): a bar filled to pct per cent. meterHtml is its
// string form, for the views that write HTML strings: the same div, pct escaped with the shell's map.
import './meter.css';

export type MeterProps = {
  pct: number;
};

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export default function Meter({ pct }: MeterProps) {
  return <div className="meter"><span style={{ width: `${pct}%` }}></span></div>;
}

export function meterHtml({ pct }: MeterProps): string {
  return `<div class="meter"><span style="width:${esc(pct)}%"></span></div>`;
}
