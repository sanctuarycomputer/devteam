'use client';
// kit-1002: library's client code. Its top level runs once when its chunk loads in the browser and registers
// library's 2 COMPAT globals (hostHere, renderLibrary), and THUMBS and THUMB_MAX, which test/dashboard-library.test.mjs
// and test/library-card-menu.test.mjs read in the page though COMPAT's scan missed them: values, so getters over the
// modules' bindings, as APPS.md's compatibility surface says. index.html's are consts, so each setter throws what an
// assignment to one throws there. expose() registers nothing on the server, and the properties are defined only where
// a window exists. LibraryClient renders nothing; its one effect runs bootLibrary() once, behind this module's flag,
// so a remount (development's double effect) adds no second listener or poll. A throw in the boot (until the viewer
// is ported, its observer of #artifact-view, which the viewer's stub doesn't render) goes to reportError(): the page
// reports it as index.html reports a load statement that throws, and React doesn't unmount the page over an effect's
// uncaught error.
import { useEffect } from 'react';
import { hostHere } from '../../lib/library-items';
import { expose } from '../../shared/compat';
import { bootLibrary } from './boot';
import { renderLibrary } from './render';
import { THUMB_MAX, THUMBS } from './thumbs';
import './wire';

expose('hostHere', hostHere);
expose('renderLibrary', renderLibrary);
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'THUMBS', { get: () => THUMBS, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
  Object.defineProperty(window, 'THUMB_MAX', { get: () => THUMB_MAX, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
}

let booted = false; // bootLibrary() has run

export default function LibraryClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    try {
      bootLibrary();
    } catch (e) {
      reportError(e);
    }
  }, []);
  return null;
}
