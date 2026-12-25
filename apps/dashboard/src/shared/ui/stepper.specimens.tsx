import type { Specimen } from '../../views/design-system/specimen';
import Stepper from './stepper';

export const specimens: Specimen[] = [
  { title: 'Default', render: () => <Stepper setting="workers" value="4" /> },
  { title: 'No limit', render: () => <Stepper setting="workers" value="–" /> },
  { title: 'Disabled', note: 'while a change is saving', render: () => <Stepper setting="workers" value="4" disabled /> },
  { title: 'Text to escape', note: 'its setting holds & " and \'', render: () => <Stepper setting={'Fish & "chips", it\'s on'} value="4" /> },
];
