// Finding templates from devteam.mjs, for the owner-ack probes (test/ack-budget.test.mjs): every
// add(<severity>, '<kind>', subject, detail, …) call's detail as template literals, and each one
// instantiated three ways: as is, with a different clock, with a different measurement.
export function scanTemplates(SRC) {
  // the end of a JS token run from i: a string, template or bracketed group, string-aware
  const skipString = (s, i) => { const q = s[i]; i++; while (i < s.length && s[i] !== q) { if (s[i] === '\\') i++; i++; } return i + 1; };
  function skipTemplate(s, i) { i++; while (i < s.length && s[i] !== '`') { if (s[i] === '\\') { i += 2; continue; } if (s[i] === '$' && s[i + 1] === '{') { i = skipExpr(s, i + 2, '}'); continue; } i++; } return i + 1; }
  // from i to the matching close (exclusive of nothing: returns index after close)
  function skipExpr(s, i, close) {
    let depth = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === "'" || c === '"') { i = skipString(s, i); continue; }
      if (c === '`') { i = skipTemplate(s, i); continue; }
      if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (depth === 0) return i + 1; depth--; }
      i++;
    }
    return i;
  }
  // top-level args of a call whose "(" is at i-1
  function args(s, i) {
    const out = []; let start = i; let depth = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === "'" || c === '"') { i = skipString(s, i); continue; }
      if (c === '`') { i = skipTemplate(s, i); continue; }
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (depth === 0) { out.push(s.slice(start, i).trim()); return out; } depth--; }
      else if (c === ',' && depth === 0) { out.push(s.slice(start, i).trim()); start = i + 1; }
      i++;
    }
    return out;
  }
  // the top-level template literals in a chunk of code
  function templates(code) {
    const out = []; let i = 0;
    while (i < code.length) {
      const c = code[i];
      if (c === "'" || c === '"') { i = skipString(code, i); continue; }
      if (c === '/' && code[i + 1] === '/') { while (i < code.length && code[i] !== '\n') i++; continue; }
      if (c === '`') { const e = skipTemplate(code, i); out.push(code.slice(i + 1, e - 1)); i = e; continue; }
      i++;
    }
    return out;
  }
  const calls = [];
  for (const m of SRC.matchAll(/\badd\(/g)) {
    const a = args(SRC, m.index + 4);
    const k = /^'([a-z][a-z0-9-]+)'$/.exec(a[1] ?? '');
    if (!k || a.length < 4) continue;
    const detail = a[3];
    let tpls = templates(detail);
    const plain = /^'[^']*'$|^"[^"]*"$/.test(detail);
    // a list joined into the detail: its templates, from the statements that build it above the call
    const list = /^(\w+)(?:\.filter\(Boolean\))?\.join\(/.exec(detail);
    if (list) {
      const name = list[1];
      const before = SRC.slice(Math.max(0, SRC.lastIndexOf('\n', m.index - 1) - 6000), m.index);
      const at = Math.max(before.lastIndexOf(`const ${name} = [`), before.lastIndexOf(`let ${name} = [`));
      if (at >= 0) { const open = before.indexOf('[', at); tpls = tpls.concat(templates(before.slice(open, skipExpr(before, open + 1, ']')))); }
      for (const p of before.matchAll(new RegExp(`\\b${name}\\.push\\(`, 'g'))) tpls = tpls.concat(templates(before.slice(p.index, skipExpr(before, p.index + name.length + 6, ')'))));
    }
    calls.push({ kind: k[1], detail, plain, templates: tpls, line: SRC.slice(0, m.index).split('\n').length });
  }
  return calls;
}
// One template, instantiated: each top-level ${…} slot is a clock (a number with a time unit after it,
// or a duration formatter) or a measurement; a slot holding a template is that template, instantiated.
const UNIT = /^\s?(?:ms|s|m|h|d|w|secs?|seconds?|mins?|minutes?|hrs?|hours?|days?|weeks?|months?)(?:\(s\))?(?![\w%])/;
const FORMATTER = /\b(fmtMs|ageOf)\(/;
export function instantiate(tpl, pick, n = { i: 0 }) {
  let out = ''; let i = 0; const roles = [];
  while (i < tpl.length) {
    if (tpl[i] === '\\') { out += tpl[i + 1]; i += 2; continue; }
    if (tpl[i] === '$' && tpl[i + 1] === '{') {
      let j = i + 2; let depth = 0;
      while (j < tpl.length) { const c = tpl[j]; if (c === '`') { j++; while (j < tpl.length && tpl[j] !== '`') { if (tpl[j] === '\\') j++; j++; } } else if (c === "'" || c === '"') { const q = c; j++; while (j < tpl.length && tpl[j] !== q) { if (tpl[j] === '\\') j++; j++; } } else if (c === '{') depth++; else if (c === '}') { if (depth === 0) break; depth--; } j++; }
      const expr = tpl.slice(i + 2, j);
      const rest = tpl.slice(j + 1);
      const inner = /`((?:[^`\\]|\\.)*)`/.exec(expr);
      if (inner && !/^\s*['"]/.test(expr)) { const r = instantiate(inner[1], pick, n); out += r.text; roles.push(...r.roles); }
      else { const role = FORMATTER.test(expr) ? 'formatted' : UNIT.test(rest) ? 'clock' : 'measure'; roles.push(role); out += pick(role, n.i++); }
      i = j + 1; continue;
    }
    out += tpl[i]; i++;
  }
  return { text: out, roles };
}
// base, every clock moved with the measurements as they were, and each measurement moved alone
export function variants(tpl) {
  const v = (clock, moved = -1) => instantiate(tpl, (role, i) => (role === 'formatted' ? `${clock} min` : role === 'clock' ? String(clock) : String(i === moved ? 5 : 3)));
  const base = v(7);
  return { base: base.text, clock: v(9).text, measures: base.roles.map((r, i) => (r === 'measure' ? v(7, i).text : null)).filter((x) => x !== null), roles: base.roles };
}
