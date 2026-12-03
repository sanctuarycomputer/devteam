import type { Specimen } from '../../views/design-system/specimen';
import Stat from './stat';

export const specimens: Specimen[] = [
  { title: 'Default', render: () => <Stat><span>calls since Nov 2</span><b>14</b></Stat> },
  { title: 'With a line under it', render: () => <Stat title="What a point of work cost"><span className="k">Cost</span><b>$4.10</b><span className="dim">per point</span></Stat> },
  { title: 'With its grid span', note: 'Overview\'s tile: its span comes first in the class', render: () => <Stat className="c3" title="Tickets merged in the last 7 days"><span className="k">Merged <i className="icon-info" aria-hidden="true"></i></span><b>12</b></Stat> },
  { title: 'Text to escape', note: 'its title holds & " and \'', render: () => <Stat title={'Fish & "chips", it\'s on'}><span className="k">Cost</span><b>$4.10</b><span className="dim">per point</span></Stat> },
];
