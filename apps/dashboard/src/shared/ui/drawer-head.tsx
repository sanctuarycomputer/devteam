// The peek drawer's head (layout.css: .drawer-head, .end): its title, which the view fills by id, and what
// sits at its end (the close button). No string form: only a JSX view renders it.
import type { ReactNode } from 'react';

export type DrawerHeadProps = {
  titleId: string;
  end?: ReactNode;
};

export default function DrawerHead({ titleId, end }: DrawerHeadProps) {
  return <div className="drawer-head"><h2 id={titleId}></h2><span className="end">{end}</span></div>;
}
