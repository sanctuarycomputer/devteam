import type { Specimen } from '../../views/design-system/specimen';
import AttachmentPill from './attachment-pill';

export const specimens: Specimen[] = [
  { title: 'Uploaded', render: (on) => <AttachmentPill state="ok" id="p-1" name="notes.md" icon="icon-file-text" size="1.2 KB" onRemove={on('remove')} /> },
  { title: 'Uploading', render: (on) => <AttachmentPill state="up" id="p-2" name="screenshot.png" icon="icon-image" size="640.0 KB" onRemove={on('remove')} /> },
  { title: 'Refused', render: (on) => <AttachmentPill state="refused" id="p-3" name="build.log" icon="icon-file" size="3.4 MB" why={'The upload was cut off: the file may be over this machine\'s limit, or the dashboard stopped.'} onRemove={on('remove')} /> },
  { title: 'Long name', render: (on) => <AttachmentPill state="ok" id="p-4" name="the-release-notes-for-every-version-since-the-first-one-in-one-file.md" icon="icon-file-text" size="48.0 KB" onRemove={on('remove')} /> },
  { title: 'Text to escape', note: 'its name holds & " and \'', render: (on) => <AttachmentPill state="ok" id="p-5" name={'Fish & "chips", it\'s on.md'} icon="icon-file-text" size="3 B" onRemove={on('remove')} /> },
];
