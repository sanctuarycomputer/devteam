'use client';
// kit-1000: the viewer's client code. Its top level runs once when its chunk loads in the browser. It registers the
// stage's 3 COMPAT globals, each the binding the stage's own module uses, and defines on window the 7 viewerState values
// the kit's tests read and write in the page, as accessors over viewerState (compat.ts: a test reads and sets the value,
// every view reads the state). expose() registers nothing on the server, and the guarded block doesn't run there.
// ViewerClient renders nothing; its one effect runs bootViewer() (index.html's 7 load statements) once, behind this
// module's flag, so a remount (development's double effect) adds no second poll or listener. The shell renders it
// before Data, so its effect runs before data's boot opens anything (spec S16).
import { useEffect } from 'react';
import { expose } from '../../shared/compat';
import { artSrc, bootViewer, closeArtifact, leaveArtifact, showArtifact, showPreview, viewerHead } from './stage';
import { viewerState } from './state';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

expose('artSrc', artSrc);
expose('leaveArtifact', leaveArtifact);
expose('showArtifact', showArtifact);
// kit-1616: carry-overs test/flash-overlays.test.mjs calls in the page (APPS.md)
expose('closeArtifact', closeArtifact);
expose('showPreview', showPreview);
expose('viewerHead', viewerHead); // kit-1772: test/lib/permalinks-e2e-fixture.mjs calls it in the page

if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'AV', { get: () => viewerState.AV, set: (v: Loose) => { viewerState.AV = v; }, configurable: false });
  Object.defineProperty(window, 'avFocus', { get: () => viewerState.avFocus, set: (v: Loose) => { viewerState.avFocus = v; }, configurable: false });
  Object.defineProperty(window, 'AV_NAVS', { get: () => viewerState.AV_NAVS, set: (v: Loose) => { viewerState.AV_NAVS = v; }, configurable: false });
  Object.defineProperty(window, 'AV_RET', { get: () => viewerState.AV_RET, set: (v: Loose) => { viewerState.AV_RET = v; }, configurable: false });
  Object.defineProperty(window, 'AV_FRAME_ESC', { get: () => viewerState.AV_FRAME_ESC, set: (v: Loose) => { viewerState.AV_FRAME_ESC = v; }, configurable: false });
  Object.defineProperty(window, 'AV_LOADS', { get: () => viewerState.AV_LOADS, set: (v: Loose) => { viewerState.AV_LOADS = v; }, configurable: false });
  Object.defineProperty(window, 'TS', { get: () => viewerState.TS, set: (v: Loose) => { viewerState.TS = v; }, configurable: false });
}

let booted = false; // bootViewer() has run

export default function ViewerClient(): null {
  useEffect(() => {
    if (booted) return;
    booted = true;
    bootViewer();
  }, []);
  return null;
}
