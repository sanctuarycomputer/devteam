import type { Specimen } from '../../views/design-system/specimen';
import FileChip from './file-chip';

export const specimens: Specimen[] = [
  { title: 'A file', render: () => <FileChip name="notes.md" icon="icon-file-text" size="1.2 KB" href="/upload/q-1/notes.md" /> },
  { title: 'An image', note: 'opens in the page', render: () => <FileChip name="screenshot.png" icon="icon-image" size="640.0 KB" href="/upload/q-1/screenshot.png" image /> },
  { title: 'Gone', note: 'swept from the machine', render: () => <FileChip name="old.txt" icon="icon-file-text" size="12 B" href="/upload/q-1/old.txt" gone /> },
  { title: 'Not stored', note: 'no address to fetch it from', render: () => <FileChip name="notes.md" icon="icon-file-text" size="0 B" /> },
  { title: 'Long name', render: () => <FileChip name="the-release-notes-for-every-version-since-the-first-one-in-one-file.md" icon="icon-file-text" size="48.0 KB" href="/upload/q-1/the-release-notes-for-every-version-since-the-first-one-in-one-file.md" /> },
  { title: 'Text to escape', note: 'its name holds & " and \'', render: () => <FileChip name={'Fish & "chips", it\'s on.md'} icon="icon-file-text" size="3 B" href="/upload/q-1/fish.md" /> },
];
