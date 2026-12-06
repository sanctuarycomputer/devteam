import type { Specimen } from '../../views/design-system/specimen';
import AttachmentPill from './attachment-pill';
import DropBox from './drop-box';

export const specimens: Specimen[] = [
  { title: 'Default', render: () => <DropBox dropKey="tl:new-1" field={<textarea id="tl-c-text" rows={1} placeholder="Message"></textarea>} /> },
  { title: 'With pills', render: (on) => <DropBox dropKey="q:q-1" field={<textarea data-q="q-1" rows={1} placeholder="Add a note (optional)"></textarea>} pills={<AttachmentPill state="ok" id="p-1" name="notes.md" icon="icon-file-text" size="1.2 KB" onRemove={on('remove')} />} /> },
  { title: 'Text to escape', note: 'its key holds & " and \'', render: () => <DropBox dropKey={'Fish & "chips", it\'s on'} field={<textarea id="tl-c-text" rows={1} placeholder="Message"></textarea>} /> },
];
