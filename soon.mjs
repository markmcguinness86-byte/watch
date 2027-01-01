// Films in cinemas now or on the way, for Coming up. Runs on GitHub after the nightly collector, needs no packages.
// Usage: node soon.mjs <store folder>. Uses TMDB_KEY, and MDBLIST_KEY for scores.
import fs from 'node:fs'; import path from 'node:path';

const TMDB = process.env.TMDB_BASE || 'https://api.themoviedb.org/3', TK = (process.env.TMDB_KEY || '').trim();
const store = process.argv[2] || 'store', today = process.env.TODAY || new Date().toISOString().slice(0, 10);
const shift = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (!TK) { console.log('No TMDB_KEY, so cinema films are not collected.'); process.exit(0); }

async function tmdb(p, q = {}) {
  const u = new URL(TMDB + p); for (const k in q) u.searchParams.set(k, q[k]);
  const headers = { accept: 'application/json' };
  if (TK.length > 40) headers.authorization = 'Bearer ' + TK; else u.searchParams.set('api_key', TK);
  for (let i = 0; i < 5; i++) {
    await sleep(30);
    try {
      const r = await fetch(u, { headers, signal: AbortSignal.timeout(20000) });
      if (r.status === 404) return null;
      if (r.ok) return await r.json();
      await sleep(r.status === 429 ? (+r.headers.get('retry-after') || 2) * 1000 : 700 * 2 ** i);
    } catch { await sleep(700 * 2 ** i); }
  }
  throw new Error('TMDB did not answer for ' + p);
}

// The most popular films shown in cinemas in Italy, the UK or the US, from three months ago to 18 months ahead
const found = new Map();
for (const region of ['IT', 'GB', 'US']) for (const [from, to, pages] of [[shift(-90), today, 4], [shift(1), shift(540), 6]]) {
  for (let page = 1; page <= pages; page++) {
    const j = await tmdb('/discover/movie', { language: 'en-GB', region, with_release_type: '2|3', 'release_date.gte': from, 'release_date.lte': to, include_adult: 'false', sort_by: 'popularity.desc', page });
    for (const x of j?.results || []) found.set(x.id, x);
    if (page >= (j?.total_pages || 1)) break;
  }
}

const ids = [...found.keys()], items = [];
let i = 0, bad = 0;
await Promise.all(Array.from({ length: 10 }, async () => {
  while (i < ids.length) {
    const id = ids[i++];
    try {
      const x = await tmdb('/movie/' + id, { language: 'en-GB', append_to_response: 'release_dates,credits,videos', include_video_language: 'en,null' });
      // Old films back in cinemas are not news
      if (!x || !x.poster_path || !x.release_date || x.release_date < shift(-240)) continue;
      const of = (rg, types) => (x.release_dates?.results || []).filter(r => rg.includes(r.iso_3166_1)).flatMap(r => r.release_dates).filter(r => types.includes(r.type)).map(r => r.release_date.slice(0, 10)).sort()[0] || '';
      const cinema = rg => of([rg], [3]) || of([rg], [2]);
      const cin = { it: cinema('IT'), gb: cinema('GB'), us: cinema('US'), home: of(['IT', 'GB', 'US'], [4]) };
      if (!cin.it && !cin.gb && !cin.us) continue;
      const video = (x.videos?.results || []).filter(v => v.site === 'YouTube' && /^(Trailer|Teaser)$/.test(v.type) && /^[\w-]{6,20}$/.test(v.key)).sort((a, b) => (b.type === 'Trailer') - (a.type === 'Trailer') || b.official - a.official)[0]?.key || '';
      const orig = x.original_title !== x.title ? x.original_title : '';
      items.push({ k: 'm' + id, title: x.title, orig, p: x.poster_path, len: x.runtime || 0, g: (x.genres || []).map(g => g.id), pop: Math.round((x.popularity || 0) * 10) / 10, cin,
        // The same order as the title details in the nightly data
        d: [x.overview || '', (x.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name).slice(0, 2), (x.credits?.cast || []).slice(0, 5).map(c => c.name), orig, x.imdb_id || '', video, [], [], x.backdrop_path || ''] });
    } catch { bad++; }
  }
}));
if (bad) console.log(`::warning::${bad} cinema films had no details tonight`);
if (!items.length || bad > ids.length * .2) { console.log('::warning::Too few cinema films came back, so the last good list is kept.'); process.exit(0); }
items.sort((a, b) => b.pop - a.pop);

// Critic scores, as for the nightly titles: MDBList takes 100 films in one request. Last time's are kept if it fails
const MK = (process.env.MDBLIST_KEY || '').trim(), MDB = process.env.MDB_BASE || 'https://api.mdblist.com', file = path.join(store, 'soon.json');
const SCORES = ['rt', 'mc', 'rtn', 'mcn', 'rtu', 'mcu'];
let before = {};
try { before = Object.fromEntries(JSON.parse(fs.readFileSync(file)).items.map(x => [x.k, x])); } catch { }
for (const x of items) for (const f of SCORES) if (before[x.k]?.[f] !== undefined) x[f] = before[x.k][f];
for (let n = 0; MK && n < items.length; n += 100) {
  const part = items.slice(n, n + 100);
  try {
    const r = await fetch(`${MDB}/tmdb/movie/?apikey=${encodeURIComponent(MK)}`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'what-to-watch personal app' }, body: JSON.stringify({ ids: part.map(x => x.k.slice(1)) }), signal: AbortSignal.timeout(60000) });
    const j = r.ok ? await r.json() : null;
    // No retries: the daily allowance is shared with the nightly scores
    if (!Array.isArray(j)) { console.log(`::warning::No cinema scores this time (MDBList status ${r.status})`); break; }
    const got = new Map(j.filter(y => y?.ids?.tmdb != null).map(y => ['m' + y.ids.tmdb, y]));
    for (const x of part) {
      if (!got.has(x.k)) continue;
      for (const f of SCORES) delete x[f];
      for (const q of got.get(x.k).ratings || []) {
        const f = q.source === 'tomatoes' ? 'rt' : q.source === 'metacritic' ? 'mc' : ''; if (!f) continue;
        if (q.value > 0 || (q.value === 0 && q.votes)) { x[f] = Math.round(q.value); if (q.votes) x[f + 'n'] = q.votes; }
        if (q.url) x[f + 'u'] = String(q.url);
      }
    }
    await sleep(700);
  } catch { console.log('::warning::No cinema scores this time (MDBList did not answer)'); break; }
}
// Series with a new season, or a first one, starting in the next four months
let tv = [];
try {
  const shows = new Set();
  for (let page = 1; page <= 15; page++) {
    const j = await tmdb('/discover/tv', { language: 'en-GB', 'air_date.gte': shift(1), 'air_date.lte': shift(120), with_original_language: 'en|it', without_genres: '10763,10764,10766,10767', include_adult: 'false', sort_by: 'popularity.desc', page });
    for (const x of j?.results || []) shows.add(x.id);
    if (page >= (j?.total_pages || 1)) break;
  }
  const list = [...shows]; let n = 0, missed = 0;
  await Promise.all(Array.from({ length: 10 }, async () => {
    while (n < list.length) {
      const id = list[n++];
      try {
        const x = await tmdb('/tv/' + id, { language: 'en-GB', append_to_response: 'credits,videos', include_video_language: 'en,null' });
        const e = x?.next_episode_to_air;
        // Only the start of a season is a release; weekly episodes of shows you watch are on Coming up
        if (!x?.poster_path || !e || e.episode_number !== 1 || !e.season_number || !(e.air_date > today)) continue;
        const video = (x.videos?.results || []).filter(v => v.site === 'YouTube' && /^(Trailer|Teaser)$/.test(v.type) && /^[\w-]{6,20}$/.test(v.key))[0]?.key || '';
        const orig = x.original_name !== x.name ? x.original_name : '';
        tv.push({ k: 't' + id, title: x.name, orig, p: x.poster_path, g: (x.genres || []).map(g => g.id), pop: Math.round((x.popularity || 0) * 10) / 10, date: e.air_date, season: e.season_number, net: x.networks?.[0]?.name || '',
          d: [x.overview || '', (x.created_by || []).map(c => c.name).slice(0, 2), (x.credits?.cast || []).slice(0, 5).map(c => c.name), orig, '', video, [], [], x.backdrop_path || ''] });
      } catch { missed++; }
    }
  }));
  if (missed > list.length * .2) throw 0;
  tv.sort((a, b) => a.date.localeCompare(b.date) || b.pop - a.pop);
} catch {
  console.log('::warning::Coming series could not be collected, so the last list is kept.');
  try { tv = JSON.parse(fs.readFileSync(file)).tv || []; } catch { tv = []; }
}

fs.mkdirSync(store, { recursive: true });
fs.writeFileSync(file, JSON.stringify({ updated: new Date().toISOString(), items, tv }));
console.log(`Coming up: ${items.length} cinema films, ${items.filter(x => x.rt != null || x.mc != null).length} with scores, ${tv.length} coming series`);
