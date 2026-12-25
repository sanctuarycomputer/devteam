import type { Specimen } from '../../views/design-system/specimen';
import Meter from './meter';

export const specimens: Specimen[] = [
  { title: 'Default', render: () => <Meter pct={40} /> },
  { title: 'Empty', render: () => <Meter pct={0} /> },
  { title: 'Full', render: () => <Meter pct={100} /> },
];
