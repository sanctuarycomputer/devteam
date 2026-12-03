import type { Specimen } from '../../views/design-system/specimen';
import Button from './button';
import MenuPop from './menu-pop';

// each menu in a frame that holds its fixed box in place (ruling d-20261203-095116036)
export const specimens: Specimen[] = [
  { title: "The card's menu", note: "a card's ⋯ on the hub's overview: the project's root and port, then its two ways in", render: () => <div className="menu-pop-frame"><MenuPop role="menu" data={{ root: '/srv/beta' }}><div className="mi"><div><span>root</span><b>/srv/beta</b></div><div><span>port</span><b>4321</b></div></div><Button type="button" role="menuitem">Open its dashboard</Button><Button type="button" role="menuitem">Open in a new tab</Button></MenuPop></div> },
  { title: "A person's menu", note: "a person's ⋯ on the hub's People settings: its last item has the class red, which the hub's own CSS colours", render: () => <div className="menu-pop-frame"><MenuPop className="oa-menu" role="menu" data={{ person: 'p-2' }}><Button type="button" role="menuitem">Rename</Button><Button type="button" className="red" role="menuitem">Remove</Button></MenuPop></div> },
  { title: 'Text to escape', note: 'its data value holds & " and \'', render: () => <div className="menu-pop-frame"><MenuPop role="menu" data={{ root: 'Fish & "chips", it\'s on' }}><Button type="button" role="menuitem">Open its dashboard</Button></MenuPop></div> },
];
