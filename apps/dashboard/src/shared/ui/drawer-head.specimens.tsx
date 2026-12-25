import type { Specimen } from '../../views/design-system/specimen';
import Button from './button';
import DrawerHead from './drawer-head';

export const specimens: Specimen[] = [
  { title: 'Default', render: (on) => <DrawerHead titleId="drawer-bar-title" end={<Button kind="ghost" icon id="drawer-close" label="Close" onClick={on('close')}><i className="icon-x" aria-hidden="true"></i></Button>} /> },
  { title: 'Nothing at the end', render: () => <DrawerHead titleId="drawer-bar-title" /> },
];
