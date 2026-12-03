import type { Specimen } from '../../views/design-system/specimen';
import AttachmentPill from './attachment-pill';
import CompoundBox from './compound-box';

const MAC = { hint: '⌘↵ to send', hintTitle: 'Cmd+Enter sends; Enter adds a line' };

export const specimens: Specimen[] = [
  { title: 'Takes files', render: () => <CompoundBox dropKey="ov:q-1" take field={<textarea data-overrule="q-1" rows={1} placeholder="Your answer instead"></textarea>} button={<button className="ghost" data-overrule-send="q-1">Overrule</button>} {...MAC} /> },
  { title: 'Not on a Mac', render: () => <CompoundBox dropKey="ov:q-1" take field={<textarea data-overrule="q-1" rows={1} placeholder="Your answer instead"></textarea>} button={<button className="ghost" data-overrule-send="q-1">Overrule</button>} hint="Ctrl+↵ to send" hintTitle="Ctrl+Enter sends; Enter adds a line" /> },
  { title: 'With pills', render: (on) => <CompoundBox dropKey="q:q-1" take field={<textarea data-q="q-1" rows={1} placeholder="Add a note (optional)"></textarea>} pills={<AttachmentPill state="ok" id="p-1" name="notes.md" icon="icon-file-text" size="1.2 KB" onRemove={on('remove')} />} button={<button data-answer="q-1">Answer</button>} {...MAC} /> },
  { title: 'No files', render: () => <CompoundBox field={<textarea data-q="q-1" rows={1} placeholder="What should change?"></textarea>} {...MAC} /> },
  { title: 'A text secret', render: () => <CompoundBox secret="text" field={<textarea className="masked" rows={1} data-secret="s-1" aria-label="API_TOKEN" placeholder="Paste the value (several lines are fine)"></textarea>} {...MAC} /> },
  { title: 'A file secret', note: 'its own input is the chooser', render: () => <CompoundBox secret="file" field={<><input type="file" hidden data-secret="s-2" aria-label="TLS_CERT" /><span className="cb-fname">None</span></>} {...MAC} /> },
  { title: 'Text to escape', note: 'its key holds & " and \'', render: () => <CompoundBox dropKey={'Fish & "chips", it\'s on'} take field={<textarea id="tl-c-text" rows={1} placeholder="Message"></textarea>} {...MAC} /> },
];
