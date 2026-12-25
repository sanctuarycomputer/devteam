// The / route: the dashboard (hash routed, as today), also served at /view/artifact/<id> and
// /view/preview/<name>. It renders its root view, the shell, through the design-system gate
// (apps-src@2): at /#design-system the gate mounts that view, loaded by a dynamic import, in its place.
import Shell from '../views/shell';
import Root from '../views/design-system/gate';
import { BASE_PATH } from '../shared/paths';

export { viewport } from '../views/shell';

// kit-1954: a viewer tab is marked before the browser draws anything. The export is one page for /, /view/artifact/<id>
// and /view/preview/<name>, and it holds the dashboard; only the class `viewer` on <html> hides it (viewer.css). The
// shell adds that class once hydrated (viewerBoot), which left the dashboard drawn until then. This script, ahead of
// the shell's markup, adds it at once: the path within the app (appPath's rule, the build's base path) tested with
// viewerOf's own pattern (lib/shell-page.ts). It reads nothing else and changes nothing on any other path.
const BASE = BASE_PATH.endsWith('/') ? BASE_PATH.slice(0, -1) : BASE_PATH;
const VIEWER_MARK = `(function(){var p=location.pathname,b=${JSON.stringify(BASE)};if(b&&p.indexOf(b+'/')===0)p=p.slice(b.length);if(/^\\/view\\/(artifact|preview)\\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)$/.test(p))document.documentElement.classList.add('viewer')})()`;

export default function Page() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: VIEWER_MARK }} />
      <Root><Shell /></Root>
    </>
  );
}
