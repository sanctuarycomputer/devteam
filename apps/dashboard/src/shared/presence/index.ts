// page-parts@1 (kit-1759): who else is here, filled by kit-1764 (dashboard-shell@6's presence client, which the
// dashboard and the hub share).
//   presence.you()                           unfilled: null (the server has named no one)
//   presence.live()                          unfilled: false (no live connection, so the pages poll as they do today)
//   presenceFaces.face(person, cls, attrs)   unfilled: ''
// The port replaces the bodies and takes the names out of UNFILLED; the signatures stay. A shared module: it
// imports no code, and touches no DOM at import.
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export const UNFILLED: readonly string[] = ['presence', 'presenceFaces'];

export const presence = {
  you: (): Loose => null,
  live: (): boolean => false,
};

export const presenceFaces = {
  face: (_person?: Loose, _cls?: string, _attrs?: string): string => '',
};
