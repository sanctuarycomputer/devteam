// kit-1002: wires library's lib (src/lib/library-items.ts) once: the real state objects, so the lib and every other
// view read one value (shell.DATA, shell.PREVIEWS, overviewState.HELLO, libraryState.LIB_KINDS), and the 11 functions
// of other views its blocks call. Wiring is assignment, not work: no fetch, poll or listener. Each function is passed
// as an arrow that looks it up at call time, so an import cycle can't hand the lib a binding not yet set; until the
// viewer is ported its stubs throw `not ported: viewer`. index.tsx and client.tsx both import this module, so the lib
// is wired on the server's prerender and in the browser before any view calls it.
import { wireLibrary } from '../../lib/library-items';
import { esc } from '../../lib/shell-page';
import { overviewState } from '../overview/state';
import { psect } from '../peeks';
import { shell } from '../shell/state';
import { artSrc, artViewer, pvViewer } from '../viewer';
import { artHref, fileHref, flink, linkify, ticketMap, when } from '../words';
import { libraryState } from './state';

// `Loose` is `any`: the stubs take unknown[]; the lib's seams are untyped
type Loose = any;

wireLibrary({
  shell,
  overviewState,
  libraryState,
  esc,
  artHref: (...a: Loose[]) => (artHref as Loose)(...a),
  artSrc: (...a: Loose[]) => (artSrc as Loose)(...a),
  artViewer: (...a: Loose[]) => (artViewer as Loose)(...a),
  fileHref: (...a: Loose[]) => (fileHref as Loose)(...a),
  flink: (...a: Loose[]) => (flink as Loose)(...a),
  linkify: (...a: Loose[]) => (linkify as Loose)(...a),
  psect: (...a: Loose[]) => (psect as Loose)(...a),
  pvViewer: (...a: Loose[]) => (pvViewer as Loose)(...a),
  ticketMap: (...a: Loose[]) => (ticketMap as Loose)(...a),
  when: (...a: Loose[]) => (when as Loose)(...a),
});
