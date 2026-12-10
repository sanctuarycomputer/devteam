import type { Specimen } from '../../views/design-system/specimen';
import Button from './button';
import RowInline from './row-inline';

export const specimens: Specimen[] = [
  {
    title: 'Default',
    render: (on) => (
      <RowInline>
        <Button data={{ know: 'k-1', status: 'accepted' }} onClick={on('keep')}>Keep it</Button>
        <Button kind="ghost" data={{ know: 'k-1', status: 'retired' }} onClick={on('retire')}>Retire it</Button>
        <span className="err" id="e-k-1"></span>
      </RowInline>
    ),
  },
];
