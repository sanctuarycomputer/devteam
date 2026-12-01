// kit-1000: the viewer of the dashboard's / route, its stage ported from index.html (the css-viewer and css-av-ask
// regions, the html-viewer markup, and the stage's script lines in ./stage). A server module: its markup is exported once
// into the page, and the stage writes into it, as index.html's does. Below, every function another view calls from it
// (APPS.md, The view stubs' exports): the stage's 17, each a hoisted function that calls ./stage at call time, and the
// notes' 6, each the notes module's own function (an import cycle reads it through a hoisted declaration there; a view
// must not read one at its top level, since these bindings are set only once this module's body runs). The notes are
// kit-1086's to port, behind ./notes (spec, The notes stub).
// viewer.css first: the built sheet then puts viewer's rules where cascade.mjs's dispositions assume (spec S18).
import './viewer.css';
import * as S from './stage';
import * as N from './notes';
import ViewerClient from './client';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

export default function View() {
  return (
    <>
      <div id="artifact-view" className="no-shell" role="dialog" aria-modal="true" aria-labelledby="av-title" hidden>
        {/* --head-h tall: the kind, the title, the version pill (its list under it) and what the page says at the left; one group of
            20px pills at the right (kit-92): Reload, the Public tile, a preview's Start and Stop with its error beside them, ↗, ⋯ (its menu:
            Make public and the rest, avMoreItems), close */}
        <div className="av-bar">
          <i className="av-kind icon-layout-dashboard" aria-hidden="true"></i>
          {/* ui-candidate: version-pill (apps-src@2: src/shared/ui/ has no component yet, so the port keeps index.html's markup) */}
          <div className="av-head"><b id="av-title"></b><span className="badge" id="av-kind">Mock</span><span className="av-ver-wrap"><button type="button" className="badge ver-pill" id="av-ver" aria-haspopup="listbox" aria-expanded="false" title="Its versions"><span id="av-where"></span><i className="icon-chevron-down" aria-hidden="true"></i></button><div id="av-vers" className="av-pop" role="listbox" aria-label="Versions" hidden></div></span><span id="av-project" className="muted"></span><span id="av-note" className="badge high" hidden></span><span id="av-hint" className="muted" hidden>Click the page, then hold Shift to point at something</span></div>
          {/* ui-candidate: pill (apps-src@2: src/shared/ui/ has no component yet, so the port keeps index.html's markup) */}
          <span id="av-notes" hidden><span id="av-step"><button type="button" className="ghost av-pill" id="av-prev" title="Previous note" aria-label="Previous note">‹</button><span id="av-stepn"></span><button type="button" className="ghost av-pill" id="av-next" title="Next note" aria-label="Next note">›</button><select id="av-filter" aria-label="Which notes"><option value="check">To check</option><option value="open">Open</option><option value="all">All</option></select></span><button type="button" className="av-pill" id="av-handover" hidden></button><span className="av-pill" id="av-with" hidden></span><span className="err" id="e-avn"></span></span>
          {/* ui-candidate: pill (apps-src@2: src/shared/ui/ has no component yet, so the port keeps index.html's markup) */}
          <button className="ghost av-pill" id="av-reload" title="Load the page again" aria-label="Reload"><i className="icon-rotate-cw" aria-hidden="true"></i><span className="av-label">Reload</span></button>
          <span className="av-pub-wrap"></span>
          <span id="av-run"></span><span className="err av-run-err"></span>
          <a className="av-btn" id="av-tab" target="_blank" rel="noopener noreferrer" title="Open in a tab of its own, with its threads" aria-label="Open in new tab"><i className="icon-external-link" aria-hidden="true"></i><span className="av-label">Open in new tab</span></a>
          <span className="av-more-wrap" hidden><button type="button" className="ghost icon-btn" id="av-more" aria-haspopup="menu" aria-expanded="false" aria-label="More" title="More"><i className="icon-ellipsis" aria-hidden="true"></i></button><div id="av-more-menu" className="av-pop" role="menu" hidden></div></span>
          {/* ui-candidate: button (apps-src@2: src/shared/ui/ has no component yet, so the port keeps index.html's markup) */}
          <button className="ghost icon-btn" id="av-close" aria-label="Close"><i className="icon-x" aria-hidden="true"></i></button>
        </div>
        {/* the stage: the page in its frame, the thread pins on it, and the overlay Shift raises over it (spec §4) */}
        <div id="av-stage">
          {/* the server's policy for these pages holds whatever the frame's attributes say; the frame never shares this origin */}
          <iframe id="av-frame" title="Artifact" sandbox="allow-scripts allow-forms allow-modals allow-pointer-lock" allow="fullscreen" referrerPolicy="no-referrer"></iframe>
          {/* a preview's lens: its own origin, so it can read the app it frames. The sandbox here is advisory: the app can navigate its lens
              as itself, and no frame attribute stops that. What bounds it is this page's frame-src (the lens's origin and this page's own, which is why a page framed by one of its own origin draws one line and stops, at the top of the head) and the server's
              `sandbox` policy on the agent's HTML responses. Widening frame-src ('self' or another origin) or dropping those headers
              changes what a preview can reach, and is sandbox-relevant. */}
          <iframe id="pv-frame" title="Preview" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-pointer-lock allow-downloads" referrerPolicy="no-referrer" hidden></iframe>
          <div id="av-pins" className="av-pins"></div>
          <div id="av-over" className="av-over" hidden></div>
        </div>
      </div>
      <ViewerClient />
    </>
  );
}

export function artSrc(...a: Parameters<typeof S.artSrc>): ReturnType<typeof S.artSrc> { return S.artSrc(...a); }
// words/wire.ts:43-44 spreads a Loose[] into it: TS2556 with Parameters<> (ruling-ask-1; as m-20261128-054038815)
export function artViewer(...a: Loose[]): ReturnType<typeof S.artViewer> { return (S.artViewer as Loose)(...a); }
export function avFpSeen(...a: Parameters<typeof S.avFpSeen>): ReturnType<typeof S.avFpSeen> { return S.avFpSeen(...a); }
export function avFreshFrame(...a: Parameters<typeof S.avFreshFrame>): ReturnType<typeof S.avFreshFrame> { return S.avFreshFrame(...a); }
export function avHeader(...a: Parameters<typeof S.avHeader>): ReturnType<typeof S.avHeader> { return S.avHeader(...a); }
export function avHint(...a: Parameters<typeof S.avHint>): ReturnType<typeof S.avHint> { return S.avHint(...a); }
export function closeArtifact(...a: Parameters<typeof S.closeArtifact>): ReturnType<typeof S.closeArtifact> { return S.closeArtifact(...a); }
export function leaveArtifact(...a: Parameters<typeof S.leaveArtifact>): ReturnType<typeof S.leaveArtifact> { return S.leaveArtifact(...a); }
export function openArtifact(...a: Parameters<typeof S.openArtifact>): ReturnType<typeof S.openArtifact> { return S.openArtifact(...a); }
export function openPreview(...a: Parameters<typeof S.openPreview>): ReturnType<typeof S.openPreview> { return S.openPreview(...a); }
export function previewInfo(...a: Parameters<typeof S.previewInfo>): ReturnType<typeof S.previewInfo> { return S.previewInfo(...a); }
// words/wire.ts:43-44 spreads a Loose[] into it: TS2556 with Parameters<> (ruling-ask-1; as m-20261128-054038815)
export function pvViewer(...a: Loose[]): ReturnType<typeof S.pvViewer> { return (S.pvViewer as Loose)(...a); }
export function showArtifact(...a: Parameters<typeof S.showArtifact>): ReturnType<typeof S.showArtifact> { return S.showArtifact(...a); }
export function showPreview(...a: Parameters<typeof S.showPreview>): ReturnType<typeof S.showPreview> { return S.showPreview(...a); }
export function tsBar(...a: Parameters<typeof S.tsBar>): ReturnType<typeof S.tsBar> { return S.tsBar(...a); }
export function tsForget(...a: Parameters<typeof S.tsForget>): ReturnType<typeof S.tsForget> { return S.tsForget(...a); }
export function tsSet(...a: Parameters<typeof S.tsSet>): ReturnType<typeof S.tsSet> { return S.tsSet(...a); }

export const avNotes = N.avNotes;
export const avRecipient = N.avRecipient;
export const avShowMe = N.avShowMe;
export const avStep = N.avStep;
export const tNoteState = N.tNoteState;
export const tShot = N.tShot;
