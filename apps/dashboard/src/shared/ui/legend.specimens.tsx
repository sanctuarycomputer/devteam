import type { Specimen } from '../../views/design-system/specimen';
import Legend from './legend';

export const specimens: Specimen[] = [
  { title: 'Default', note: 'the burn-up\'s', render: () => <Legend id="legend"><span><i className="done"></i>done</span><span><i className="scope"></i>scope</span><span><i className="fc"></i>forecast</span><span className="dim">points: S = 1, M = 2</span></Legend> },
  { title: 'With its own class', note: 'a peek\'s time per phase', render: () => <Legend className="phase-legend"><span><i className="ph-make"></i>build 3.0h</span><span><i className="ph-wait"></i>final review 40m</span></Legend> },
  { title: 'Text to escape', note: 'its id holds & " and \'', render: () => <Legend id={'l-Fish & "chips", it\'s on'}><span><i className="done"></i>done</span></Legend> },
];
