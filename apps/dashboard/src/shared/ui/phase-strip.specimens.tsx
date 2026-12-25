import type { Specimen } from '../../views/design-system/specimen';
import PhaseStrip from './phase-strip';

export const specimens: Specimen[] = [
  {
    title: 'Default',
    render: () => (
      <PhaseStrip label="build 3.0h, final review 40m, blocked 1.2h">
        <span className="ph ph-make" style={{ width: '61.64%' }} title="build: 3.0h"></span><span className="ph ph-wait" style={{ width: '13.70%' }} title="final review: 40m"></span><span className="ph ph-stop" style={{ width: '24.66%' }} title="blocked: 1.2h"></span>
      </PhaseStrip>
    ),
  },
  { title: 'One phase', render: () => <PhaseStrip label="build 2.5h"><span className="ph ph-make" style={{ width: '100.00%' }} title="build: 2.5h"></span></PhaseStrip> },
  { title: 'Text to escape', note: 'its label holds & " and \'', render: () => <PhaseStrip label={'Fish & "chips", it\'s on 1.0h'}><span className="ph ph-other" style={{ width: '100.00%' }} title={'Fish & "chips", it\'s on: 1.0h'}></span></PhaseStrip> },
];
