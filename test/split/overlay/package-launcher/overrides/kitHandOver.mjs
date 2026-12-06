// override kitHandOver sha256:5c72596903b5a1b0c2195145b9d9c646bb285684b40cad70844c75320acdf0f4
// How a dashboard whose kit changed hands over to the new code: 'exit' where something restarts it
// (DEVTEAM_DASHBOARD_RESTART=exit, or a while loop around it, as the box's image runs it), 'respawn'
// where it is its own tmux pane's process (a laptop's window: tmux runs the pane's command again),
// else 'stay' (nothing would start it again). The first that holds wins. A pane is respawned only when
// its process is this one, or the one shell running it: a dashboard a test or a probe started inside
// a worker's pane inherits that pane's TMUX_PANE, and must never respawn it.
// kit-1124: from R, the box's loop and a laptop's pane run main's launcher (kit-package@1), which starts
// this process and waits on it. When this process's parent is main's launcher running `dashboard`, the
// launcher stands where this process stood: its parent is judged for the loop, and its pid for the pane
// (it passes HUP and TERM on, and exits with this process's status). The parent is read from its argv
// (/proc, else ps), never from DEVTEAM_LAUNCHED, which the entry drops before any module loads.
function kitHandOver() {
  const want = process.env.DEVTEAM_DASHBOARD_RESTART;
  if (want === 'off') return { how: 'stay', why: 'DEVTEAM_DASHBOARD_RESTART=off' };
  if (want === 'exit') return { how: 'exit' };
  const ps = (field, pid) => { try { return execFileSync('ps', ['-ww', '-o', `${field}=`, '-p', String(pid)], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
  // main's launcher running dashboard: argv node [-options] <main's docs/devteam/scripts/devteam.mjs> dashboard …. It
  // is known by its argv alone, never by that file's text now: a pulled revert of R's sync turns that file back
  // into the single file under the running launcher, and that is a restart this must judge. (The single file never
  // starts a dashboard as its child: it is the dashboard.) A relative script is the launcher's cwd's, which is this
  // process's (it starts the kit with no cwd of its own, and the kit never changes it).
  const launcherAt = (pid) => {
    let argv = null;
    try { argv = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean); } catch {}
    if (!argv) argv = ps('args', pid).split(/\s+/).filter(Boolean);
    let i = 1;
    while (i < argv.length && argv[i].startsWith('-')) i++;
    if (argv[i + 1] !== 'dashboard') return false;
    const main = path.join(mainRoot, 'docs', 'devteam', 'scripts', 'devteam.mjs');
    const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };
    const file = real(path.resolve(argv[i]));
    return !!file && file === real(main);
  };
  const launched = launcherAt(process.ppid);
  const me = launched ? process.ppid : process.pid;
  const up = launched ? Number(ps('ppid', process.ppid)) || 0 : process.ppid;
  const parent = up ? ps('args', up) : '';
  // a shell running a command line (sh -c '…'), and that line runs the dashboard: never an agent or
  // anything else whose own arguments happen to hold the word
  const shellRunning = /^(\S*\/)?(sh|bash|dash|zsh|ksh|ash)\s+(-\S+\s+)*-\w*c\w*\s/.test(parent) && /\bdashboard\b/.test(parent);
  if (shellRunning && /\bwhile\b/.test(parent)) return { how: 'exit' };
  if (process.env.TMUX && process.env.TMUX_PANE) {
    let pid = null;
    try { pid = Number(execFileSync('tmux', ['display-message', '-p', '-t', process.env.TMUX_PANE, '#{pane_pid}'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch {}
    if (pid === me || (pid === up && shellRunning)) return { how: 'respawn', pane: process.env.TMUX_PANE };
  }
  return { how: 'stay', why: launched ? "main's launcher runs it, and no while loop runs the launcher and the launcher is not its own tmux pane" : 'no while loop runs it and it is not its own tmux pane' };
}
