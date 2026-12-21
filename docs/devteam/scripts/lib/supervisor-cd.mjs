/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { command } from './state.mjs';
import { here } from './state.mjs';
/* imports end */
/* supervisor-cd start */
// Why a command is refused in the supervisor's session, for a cd or pushd that would leave the session
// inside a worktree (under a .worktrees folder), or null. Claude Code keeps that folder for every later
// command and tells the session to stay in it, and the kit then takes the session for that ticket's
// (supervisor.md §1). Only a cd in the shell itself counts, not one in ( ), $(…), a pipeline, sh -c or a
// job ended by &. The first one is refused, even if a later cd goes back: a command that fails between them
// leaves the session there. A subagent's call (agent_id) is left alone: its folder is never the session's.
// So is one Claude Code runs in the background. A folder that can't be made out goes through, unless its
// own text goes below .worktrees/ (/repo/.worktrees/$T). Over 20,000 characters, 200 cds
// or 100 nested groups it looks no further: the hook must stay quick.
// lex: bash-ok's; input: the hook's. bash-ok (the top of this file) calls it before any later line has
// run, so it is a function and uses only the imports.
export function strayCd(lex, input) {
  if (process.env.DEVTEAM_ROLE !== 'supervisor' || ['DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_THREAD'].some((k) => process.env[k]) || input.agent_id) return null;
  const { command, run_in_background: background } = input.tool_input;
  if (background === true || command.length > 20000) return null;
  const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/;
  // the commands that run in the shell itself, in order: not those in ( ), in a pipeline or before an &,
  // a whole { }, if or loop in one included. for, select: the variable they set
  const OPENS = { '{': '{', if: 'if', while: 'do', until: 'do', for: 'do', select: 'do', case: 'case' };
  const CLOSES = { '}': '{', fi: 'if', done: 'do', esac: 'case' };
  const inShell = (toks) => {
    const items = [];
    const stack = [];
    const open = (kind) => stack.push({ kind, all: [], list: [], pipe: [], piped: false });
    const top = () => stack[stack.length - 1];
    const gone = (list) => { for (const x of list) x.here = false; };
    const put = (x) => { const f = top(); if (f.piped) x.here = false; f.all.push(x); f.list.push(x); f.pipe.push(x); };
    const close = () => { const f = stack.pop(); if (f.kind === '(') gone(f.all); f.all.forEach(put); };
    const next = (list) => { const f = top(); if (list) f.list = []; f.pipe = []; f.piped = false; };
    open('');
    let goesOn = false; // after | && ||, a newline ends nothing
    for (let n = 0; n < toks.length; n++) {
      const t = toks[n];
      if (stack.length > 100) return []; // nested past any real command
      if (t === '\n' && goesOn) continue;
      goesOn = false;
      if (Array.isArray(t)) {
        let i = 0;
        for (; i < t.length; i++) {
          const w = t[i].text;
          if (['then', 'do', 'else', 'elif', '!'].includes(w)) continue;
          if (w === 'time') { if (t[i + 1]?.text === '-p') i++; continue; }
          if (w === 'function') { i++; continue; } // its name
          if (Object.hasOwn(CLOSES, w)) { if (top().kind === CLOSES[w]) close(); i = t.length; break; }
          if (!Object.hasOwn(OPENS, w)) break;
          open(OPENS[w]);
          if (['for', 'select', 'case'].includes(w)) { if (w !== 'case' && t[i + 1]) items.push({ here: true, sets: t[i + 1].text }); i = t.length; break; }
        }
        if (i < t.length) { const x = { here: true, words: t.slice(i) }; items.push(x); put(x); }
      } else if (t === '(') open('(');
      else if (t === ')') { if (top().kind === '(') close(); else next(true); } // else a case's pattern ends
      else if (t !== ';' && t !== '\n' && toks[n + 1] === t) { n++; goesOn = true; next(false); } // && ||
      else if (t === '|') { if (toks[n + 1] === '&') n++; goesOn = true; gone(top().pipe); top().pipe = []; top().piped = true; }
      else { if (t === '&') gone(top().list); next(true); }
    }
    while (stack.length > 1) close();
    return items.filter((x) => x.here);
  };
  const main = path.resolve(path.dirname(process.argv[1]), '..', '..', '..');
  const q = (p) => (/^[\w@%+=:,./-]+$/.test(p) ? p : `'${p.replaceAll("'", "'\\''")}'`);
  const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
  const under = (p, root) => p === root || p.startsWith(`${root}${path.sep}`);
  const roots = [main, real(main)]; // which may be under a .worktrees folder itself
  const store = real(path.join(main, '.worktrees')); // which may be a link
  const below = (p) => {
    const parts = p.slice(roots.find((x) => under(p, x))?.length ?? 0).split(path.sep);
    return (parts.includes('.worktrees') && parts.indexOf('.worktrees') < parts.length - 1) || (p !== store && under(p, store));
  };
  let dir = typeof input.cwd === 'string' && path.isAbsolute(input.cwd) ? input.cwd : null; // null: not known
  let cds = 0;
  const HIDDEN = '\0'; // stands for what can't be made out
  const vars = new Map([['HOME', process.env.HOME ?? HIDDEN]]);
  // a word's text with the variables set earlier in the line put in, and HIDDEN for anything else the shell
  // would expand. Over 4,096 characters, more than a path can have, it is all HIDDEN
  const value = ({ text, expands }) => {
    let v = '';
    for (let i = 0; i < text.length && v.length <= 4096; i++) {
      const c = text[i];
      let end = i;
      let put = c;
      if (expands && '*?[]{}'.includes(c)) put = HIDDEN;
      else if (expands && c === '`') { put = HIDDEN; end = text.indexOf('`', i + 1); }
      else if (expands && c === '$' && text[i + 1] === '(') {
        put = HIDDEN;
        let depth = 0;
        for (end = i + 1; end < text.length; end++) if (text[end] === '(') depth++; else if (text[end] === ')' && --depth === 0) break;
      } else if (expands && c === '$') {
        const brace = text[i + 1] === '{';
        end = brace ? text.indexOf('}', i) : i + (/^\w*/.exec(text.slice(i + 1, i + 257))[0].length);
        const [, name, , other] = /^(\w+)(:?\?.*|:?-(.*))?$/s.exec(end < 0 ? '' : text.slice(i + (brace ? 2 : 1), brace ? end : end + 1)) ?? [];
        put = (name === 'PWD' ? dir : vars.get(name)) ?? (other && !/[$`]/.test(other) ? other : HIDDEN);
      }
      v += put;
      if (end < 0) break;
      i = end;
    }
    if (v.length > 4096) return HIDDEN;
    return /^~(?=\/|$)/.test(v) ? `${vars.get('HOME')}${v.slice(1)}` : v;
  };
  for (const { words, sets } of inShell(lex(command).toks)) {
    if (sets) { vars.set(sets, HIDDEN); continue; }
    const set = /^(?:export|readonly|declare|local|typeset)$/.test(words[0].text) ? words.slice(1) : words;
    if (set !== words || words.every((w) => ASSIGN.test(w.text))) {
      for (const w of set) if (ASSIGN.test(w.text)) { const at = w.text.indexOf('='); vars.set(w.text.slice(0, at), value({ text: w.text.slice(at + 1), expands: w.expands })); }
      continue;
    }
    let i = words.findIndex((w) => !ASSIGN.test(w.text));
    while (['command', 'builtin'].includes(words[i]?.text)) i++;
    const name = words[i]?.text;
    if (name === 'popd') dir = null;
    if (name !== 'cd' && name !== 'pushd') continue;
    if (++cds > 200) return null;
    i++;
    while (/^-(?:[LPe@]+|-)$/.test(words[i]?.text ?? '')) i++;
    const to = words[i] ? value(words[i]) : name === 'cd' ? vars.get('HOME') : '-';
    if (to === '') continue;
    const known = !to.includes(HIDDEN);
    if (to === '-' || (name === 'pushd' && /^[-+]/.test(to))) { dir = null; continue; }
    const at = path.isAbsolute(to) ? path.resolve(to) : known && dir ? path.resolve(dir, to) : path.normalize(to);
    dir = known && path.isAbsolute(at) && at.length <= 4096 ? at : null;
    if (below(at) || (dir && below(real(dir)))) {
      const show = (known ? q(at) : words[i].text).slice(0, 300);
      return `devteam: not run: \`${words.map((w) => w.text).join(' ').slice(0, 160)}\` would leave this session inside a worktree. Claude Code keeps the folder a plain cd ends in for every later command, and the kit then takes the supervisor for that worktree's session. Run it again as \`git -C ${show} …\`, with absolute paths, or in a subshell: \`(cd ${show} && …)\`. If the session is in a worktree already, go back first: \`cd ${q(main)}\`.`;
    }
  }
  return null;
}
/* supervisor-cd end */
