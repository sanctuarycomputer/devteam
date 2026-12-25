// kit-1002: the Library page of the dashboard's / route, ported from index.html (library's lines: the css-library
// region, the html-library markup, and the script from preview-cards through library-versions). A server module: its
// markup is exported once into the page, and the script writes into it, as index.html's does. The four blocks tests
// load alone are the lib's (src/lib/library-items.ts), wired by ./wire; renderLibrary is ./render, the thumbnails
// ./thumbs, the side peek ./peek, the viewer bar's versions ./versions, and the statements index.html runs at load
// ./boot, which ./client's effect runs once. Below, every function another view calls from it (APPS.md, The view
// stubs' exports), each a hoisted function with the stub's call shape (any arguments, passed on whole) that calls
// library's module at call time. Library's modules import other views, so call these from a function another view
// runs later, never at its top level.
import './library.css';
import './wire';
import * as Items from '../../lib/library-items';
import * as Peek from './peek';
import * as Render from './render';
import * as Versions from './versions';
import LibraryClient from './client';

// `Loose` is `any`: index.html's functions take untyped arguments; a cast is a type only (SWC strips it)
type Loose = any;

export default function View() {
  return (
    <>
      <section id="library" data-page="library">
        <div id="lib-top" hidden></div>
        <div className="cards" id="lib-grid"></div>
      </section>
      <LibraryClient />
    </>
  );
}

export function avKindDraw(...a: Loose[]): ReturnType<typeof Versions.avKindDraw> {
  return (Versions.avKindDraw as (...x: Loose[]) => ReturnType<typeof Versions.avKindDraw>)(...a);
}
export function avPopsClose(...a: Loose[]): ReturnType<typeof Versions.avPopsClose> {
  return (Versions.avPopsClose as (...x: Loose[]) => ReturnType<typeof Versions.avPopsClose>)(...a);
}
export function avPubDraw(...a: Loose[]): ReturnType<typeof Versions.avPubDraw> {
  return (Versions.avPubDraw as (...x: Loose[]) => ReturnType<typeof Versions.avPubDraw>)(...a);
}
export function avRunDraw(...a: Loose[]): ReturnType<typeof Versions.avRunDraw> {
  return (Versions.avRunDraw as (...x: Loose[]) => ReturnType<typeof Versions.avRunDraw>)(...a);
}
export function avRunErr(...a: Loose[]): ReturnType<typeof Versions.avRunErr> {
  return (Versions.avRunErr as (...x: Loose[]) => ReturnType<typeof Versions.avRunErr>)(...a);
}
export function avVerDraw(...a: Loose[]): ReturnType<typeof Versions.avVerDraw> {
  return (Versions.avVerDraw as (...x: Loose[]) => ReturnType<typeof Versions.avVerDraw>)(...a);
}
export function hostHere(...a: Loose[]): ReturnType<typeof Items.hostHere> {
  return (Items.hostHere as (...x: Loose[]) => ReturnType<typeof Items.hostHere>)(...a);
}
export function openLib(...a: Loose[]): ReturnType<typeof Peek.openLib> {
  return (Peek.openLib as (...x: Loose[]) => ReturnType<typeof Peek.openLib>)(...a);
}
export function pageHello(...a: Loose[]): ReturnType<typeof Items.pageHello> {
  return (Items.pageHello as (...x: Loose[]) => ReturnType<typeof Items.pageHello>)(...a);
}
export function PEEK_ART_CTX(...a: Loose[]): ReturnType<typeof Items.PEEK_ART_CTX> {
  return (Items.PEEK_ART_CTX as (...x: Loose[]) => ReturnType<typeof Items.PEEK_ART_CTX>)(...a);
}
export function peekArtifacts(...a: Loose[]): ReturnType<typeof Items.peekArtifacts> {
  return (Items.peekArtifacts as (...x: Loose[]) => ReturnType<typeof Items.peekArtifacts>)(...a);
}
export function peekArtSection(...a: Loose[]): ReturnType<typeof Items.peekArtSection> {
  return (Items.peekArtSection as (...x: Loose[]) => ReturnType<typeof Items.peekArtSection>)(...a);
}
export function previewHere(...a: Loose[]): ReturnType<typeof Items.previewHere> {
  return (Items.previewHere as (...x: Loose[]) => ReturnType<typeof Items.previewHere>)(...a);
}
export function previewLinkHtml(...a: Loose[]): ReturnType<typeof Items.previewLinkHtml> {
  return (Items.previewLinkHtml as (...x: Loose[]) => ReturnType<typeof Items.previewLinkHtml>)(...a);
}
export function renderLibrary(...a: Loose[]): ReturnType<typeof Render.renderLibrary> {
  return (Render.renderLibrary as (...x: Loose[]) => ReturnType<typeof Render.renderLibrary>)(...a);
}
// a viewer tab's /api/view answer, for the Public tile and ⋯'s Make public (the data view's viewerArtifact and its poll)
export function viewerPublicFrom(...a: Loose[]): ReturnType<typeof Versions.viewerPublicFrom> {
  return (Versions.viewerPublicFrom as (...x: Loose[]) => ReturnType<typeof Versions.viewerPublicFrom>)(...a);
}
