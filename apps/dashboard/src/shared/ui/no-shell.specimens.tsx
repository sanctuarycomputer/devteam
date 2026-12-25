import type { Specimen } from '../../views/design-system/specimen';
import Empty from './empty';
import NoShell from './no-shell';

export const specimens: Specimen[] = [
  { title: 'Default', note: 'a peek\'s page markup, fenced', render: () => <NoShell><p className="small muted">ETA Dec 9 at the recent 2.4 points a day · 3 of 8 tickets left</p></NoShell> },
  { title: 'A section', note: 'the review page, hidden until it opens', render: () => <NoShell as="section" id="review-view" hidden><div id="rv-head"></div></NoShell> },
  { title: 'A dialog', note: 'the viewer, hidden until it opens', render: () => <NoShell id="artifact-view" role="dialog" modal labelledBy="av-title" hidden /> },
  { title: 'The thread layer', render: () => <NoShell id="tl" /> },
  { title: 'A slot', note: 'where the in-panel thread card goes', render: () => <NoShell id="th-card-slot" /> },
  { title: 'Text to escape', note: 'its label holds & " and \'', render: () => <NoShell label={'Fish & "chips", it\'s on'}><Empty>None</Empty></NoShell> },
];
