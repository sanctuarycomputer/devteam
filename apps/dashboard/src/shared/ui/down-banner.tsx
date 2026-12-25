// The Overview's sensors-down alert (shell.css css-misc: .down-banner): hidden until a sensor is down, then
// the view fills it. Not a Banner: its class is down-banner alone. No string form: only a JSX view renders it.
import type { ReactNode } from 'react';

export type DownBannerProps = {
  id?: string;
  hidden?: boolean;
  children?: ReactNode;
};

export default function DownBanner({ id, hidden, children }: DownBannerProps) {
  return <div id={id} className="down-banner" role="alert" hidden={hidden}>{children}</div>;
}
