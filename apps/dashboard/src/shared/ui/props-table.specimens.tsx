import type { Specimen } from '../../views/design-system/specimen';
import PropsTable from './props-table';

export const specimens: Specimen[] = [
  { title: 'Default', render: () => <PropsTable rows={[['Ticket', 'kit-1041'], ['Phase', 'spec']]} /> },
  { title: 'With tips', render: () => <PropsTable rows={[['Risk', 'normal', 'How likely the change breaks something'], ['Size', 'M']]} /> },
  { title: 'An empty value', render: () => <PropsTable rows={[['Owner', null]]} /> },
  { title: 'No rows', render: () => <PropsTable rows={[]} /> },
  { title: 'A markup value', render: () => <PropsTable rows={[['Ticket', <code>kit-1042</code>]]} /> },
  { title: 'Text to escape', note: 'its label and tip hold & " and \'', render: () => <PropsTable rows={[['Fish & "chips", it\'s on', 'yes', 'Fish & "chips", it\'s on']]} /> },
];
