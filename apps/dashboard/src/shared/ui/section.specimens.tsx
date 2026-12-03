import type { Specimen } from '../../views/design-system/specimen';
import Dot from './dot';
import Empty from './empty';
import RowLine from './row-line';
import Rows from './rows';
import Section from './section';

export const specimens: Specimen[] = [
  { title: 'Default', render: () => <Section label="Score"><div className="sec-b"><Empty>None</Empty></div></Section> },
  { title: 'A group', note: 'a settings group: a div, its rows the body', render: () => <Section as="div" label="Workers"><Rows><RowLine><span className="t">Limit</span></RowLine></Rows></Section> },
  { title: 'With markup', render: () => <Section label="Needs you"><div className="sec-b"><Rows><RowLine href="#q/q-1"><Dot tone="amber" /><span className="t">Which release to cut?</span><span className="r">Question</span></RowLine></Rows></div></Section> },
  { title: 'Text to escape', note: 'its label holds & " and \'', render: () => <Section label={'Fish & "chips", it\'s on'}><div className="sec-b"><Empty>None</Empty></div></Section> },
];
