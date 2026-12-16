// kit-1416 (outside-row@1): rows of an outside system's observations, for the tests of what reads or
// writes them (observe-import's file, observe --source outside, the outside files' reader). The same
// arguments always give the same rows, and every row is one outsideRowProblems accepts.
//
//   outsideRows(5)                             // 5 import rows, an hour apart, two channels in turn
//   outsideRows(1000, { wild: true })          // text of every width and escape, some far past a line
//   outsideRows(9, { live: true })             // what observe --source outside is given: no id, no url…
//   fs.writeFileSync(f, outsideRows(n).map((r) => JSON.stringify(r)).join('\n'))   // the rows file
//
// opts: seed (1); start (the first row's number, 1: rows 1-10 and 6-15 share 6-10, ids and keys alike);
// from (the first row's observed_at, oldest first) and everyMinutes (60); channels; key (the source_key's
// and id's prefix, a slug); wild (false); live (false).
// A row's text holds no name, address or number shape that scrubText or gitleaks would change.
const KINDS = ['lead', 'risk', 'decision', 'question', 'fyi', 'win'];
const WORDS = ['budget', 'launch', 'contract', 'client', 'review', 'design', 'scope', 'timeline', 'agreed', 'asked', 'moved', 'shared', 'next', 'week', 'the', 'team', 'about', 'with'];
const WILD = [...WORDS, '"quoted"', 'back\\slash', 'two\nlines', 'tab\there', 'déjà', '会議の記録', '🎉', '👩‍💻', '\u0001', ' ', '𝔘𝔫𝔦'];

export function outsideRows(n, { seed = 1, start = 1, from = '2026-07-01T09:00:00.000Z', everyMinutes = 60, channels = ['google-meet', 'mail'], key = 'row', wild = false, live = false } = {}) {
  return Array.from({ length: n }, (_, at) => {
    const i = start + at;
    // each row's own sequence, from its number alone, so overlapping calls agree
    let s = (seed * 7919 + i * 104729) % 2147483647 || 1;
    const next = (m) => { s = (s * 48271) % 2147483647; return s % m; };
    const say = (words, k) => Array.from({ length: k }, () => words[next(words.length)]).join(' ');
    const when = new Date(Date.parse(from) + (i - 1) * everyMinutes * 60000).toISOString();
    const row = {
      observed_at: when,
      source_channel: channels[(i - 1) % channels.length],
      subject: `${say(WORDS, 4)} ${i}`,
      detail: wild ? `w ${say(WILD, 1 + next(i % 3 ? 120 : 2000))}` : `${say(WORDS, 12)}.`,
      source_key: `${key}-${i}`,
      kind: KINDS[next(KINDS.length)],
      salience: ['high', 'medium', 'low'][next(3)],
      valence: ['positive', 'neutral', 'negative'][next(3)],
    };
    if (live) return row;
    return {
      id: `${key}-id-${i}`, ...row,
      url: `https://notes.example/${key}/${i}`,
      props: { project: say(WORDS, 2), people: next(9), tags: [say(WORDS, 1), say(WORDS, 1)], ...(wild ? { note: say(WILD, next(30)) } : {}) },
      ...(next(4) ? {} : { triage: next(2) ? 'dismissed' : 'acted' }),
      ...(next(5) ? {} : { sightings: 2 + next(5), last_seen_at: new Date(Date.parse(when) + 3600000).toISOString() }),
    };
  });
}
