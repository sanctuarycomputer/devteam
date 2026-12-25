import type { Specimen } from '../../views/design-system/specimen';
import DownBanner from './down-banner';

export const specimens: Specimen[] = [
  { title: 'Default', note: 'a sensor down, as the view fills it', render: () => <DownBanner id="down-banner"><i className="icon-triangle-alert" aria-hidden="true"></i>{' '}<a href="#sensor/disk">disk</a> is down since Nov 27 (no answer on port 443)</DownBanner> },
  { title: 'Hidden', note: 'as the page starts', render: () => <DownBanner id="down-banner" hidden /> },
];
