// What to watch: nightly collector. Runs on GitHub, needs no packages.
// Usage: node collect.mjs <store folder>. Keys come from TMDB_KEY and OMDB_KEY.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';

const GLOBAL = 'IT', UK = 'GB';
const SERVICES = [
  { k: 'netflix', name: 'Netflix', region: GLOBAL, ids: [8], re: /^netflix( (basic|standard) with ads)?$/i },
  { k: 'prime', name: 'Prime Video', region: GLOBAL, ids: [119], re: /^(amazon )?prime video( with ads)?$/i },
  { k: 'disney', name: 'Disney+', region: GLOBAL, ids: [337], re: /^disney( ?\+| plus)$/i },
  { k: 'apple', name: 'Apple TV+', region: GLOBAL, ids: [350], re: /^apple tv( ?\+| plus)$/i },
  { k: 'paramount', name: 'Paramount+', region: GLOBAL, ids: [531], re: /^paramount( ?\+| plus)( (basic|standard|premium|with ads|basic with ads))?$/i },
  { k: 'iplayer', name: 'BBC iPlayer', region: UK, ids: [38], re: /^bbc iplayer$/i },
  { k: 'itv', name: 'ITVX', region: UK, ids: [41], re: /^itv(x| hub)?$/i },
  { k: 'c4', name: 'Channel 4', region: UK, ids: [103], re: /^(channel 4|all ?4)$/i },
  { k: 'c5', name: 'Channel 5', region: UK, ids: [], re: /^(my ?5|channel 5|5)$/i },
];
const RANGES = [['1900-01-01','1969-12-31'],['1970-01-01','1989-12-31'],['1990-01-01','1999-12-31'],['2000-01-01','2006-12-31'],['2007-01-01','2011-12-31'],['2012-01-01','2015-12-31'],['2016-01-01','2018-12-31'],['2019-01-01','2020-12-31'],['2021-01-01','2022-12-31'],['2023-01-01','2024-12-31'],['2025-01-01','2099-12-31']];
const OMDB_DAILY = +(process.env.OMDB_DAILY || 950);
const TMDB = process.env.TMDB_BASE || 'https://api.themoviedb.org/3';
const OMDB = process.env.OMDB_BASE || 'https://www.omdbapi.com/';
const store = process.argv[2] || 'store';
const TK = (process.env.TMDB_KEY || '').trim(), OK = (process.env.OMDB_KEY || '').trim();
const today = process.env.TODAY || new Date().toISOString().slice(0, 10);
const day = d => Math.floor(Date.parse(d) / 864e5), T = day(today);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = m => { console.log('::error::' + m); process.exit(1); };
if (!TK || !OK) {
  const m = `Missing secret: ${[!TK && 'TMDB_KEY', !OK && 'OMDB_KEY'].filter(Boolean).join(' and ')}. Add it under Settings > Secrets and variables > Actions, then run this again.`;
  if (process.env.EVENT === 'push') { console.log('::warning::' + m); process.exit(0); }
  fail(m);
}
// Never let a key reach the log
const clean = s => String(s).split(TK).join('***').split(OK).join('***');

let slot = 0; const GAP = +(process.env.GAP_MS || 30);
async function tmdb(p, q = {}) {
  const u = new URL(TMDB + p); for (const k in q) u.searchParams.set(k, q[k]);
  const headers = { accept: 'application/json' };
  if (TK.length > 40) headers.authorization = 'Bearer ' + TK; else u.searchParams.set('api_key', TK);
  for (let i = 0; i < 6; i++) {
    const now = Date.now(); slot = Math.max(slot + GAP, now); await sleep(slot - now);
    try {
      const r = await fetch(u, { headers, signal: AbortSignal.timeout(20000) });
      if (r.status === 401) fail('TMDB rejected the key. Check the TMDB_KEY secret.');
      if (r.status === 404) return null;
      if (r.ok) return await r.json();
      await sleep(r.status === 429 ? (+r.headers.get('retry-after') || 2) * 1000 : 700 * 2 ** i);
    } catch { await sleep(700 * 2 ** i); }
  }
  throw new Error('TMDB did not answer for ' + p);
}
async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const x = list[i++]; await fn(x); } })); }

// ---- state
const sf = path.join(store, 'state.json.gz');
let S = { start: today, seen: {}, det: {}, om: {}, low: {} };
if (fs.existsSync(sf)) S = JSON.parse(zlib.gunzipSync(fs.readFileSync(sf)));

// ---- 1. what is on each service
const TYPES = ['movie', 'tv'], provs = {}, notes = [], base = new Map(), report = [];
for (const rg of [GLOBAL, UK]) for (const t of TYPES) provs[rg + t] = (await tmdb(`/watch/providers/${t}`, { watch_region: rg }))?.results || [];
for (const s of SERVICES) {
  const found = {}; let ok = true, matched = false;
  for (const t of TYPES) {
    const ids = provs[s.region + t].filter(p => s.ids.includes(p.provider_id) || s.re.test(p.provider_name.trim())).map(p => p.provider_id);
    if (!ids.length) continue; matched = true;
    const f = t === 'movie' ? 'primary_release_date' : 'first_air_date';
    const get = (r, page) => tmdb(`/discover/${t}`, { language: 'en-GB', watch_region: s.region, with_watch_providers: ids.join('|'), with_watch_monetization_types: 'flatrate|free|ads', include_adult: 'false', sort_by: f + '.desc', [f + '.gte']: r[0], [f + '.lte']: r[1], page });
    const take = j => { for (const x of j?.results || []) { const k = t[0] + x.id; found[k] = 1; if (!base.has(k)) base.set(k, x); } };
    try {
      const jobs = [];
      for (const r of RANGES) { const j = await get(r, 1); take(j); const n = Math.min(500, j?.total_pages || 1); if (j?.total_pages > 500) console.log(`::warning::${s.name} ${t} ${r[0]} has more than 10,000 titles; some are left out`); for (let p = 2; p <= n; p++) jobs.push([r, p]); }
      await pool(jobs, 12, async ([r, p]) => take(await get(r, p)));
    } catch (e) { ok = false; console.log('::warning::' + s.name + ': ' + clean(e.message)); }
  }
  const prev = S.seen[s.k], n = Object.keys(found).length, had = prev ? Object.values(prev).filter(v => v[1] === prev._last).length : 0;
  if (!matched || !n) ok = false;
  // A sudden collapse is usually a data fault: hold the old list for up to three nights
  if (ok && had > 50 && n < had * .6 && (S.low[s.k] = (S.low[s.k] || 0) + 1) < 3) ok = false; else if (ok) S.low[s.k] = 0;
  if (ok) {
    const m = prev || {};
    for (const k in found) { const v = m[k]; m[k] = !prev ? [0, T] : (!v || T - v[1] > 21) ? [T, T] : [v[0], T]; }
    for (const k in m) if (k !== '_last' && T - m[k][1] > 60) delete m[k];
    m._last = T; S.seen[s.k] = m;
  } else notes.push(prev ? `${s.name} could not be updated last night, so its list may be a little old.` : `${s.name} was not found in the data source.`);
  report.push({ k: s.k, name: s.name, uk: s.region === UK ? 1 : 0, n: 0 });
  console.log(`${s.name}: ${n} titles${ok ? '' : ' (not used)'}`);
}
if (!Object.keys(S.seen).length) fail('No service returned any titles.');

// ---- 2. choose the titles worth showing, and fill in the details
const on = new Map();
SERVICES.forEach((s, i) => { const m = S.seen[s.k]; if (m) for (const k in m) if (k !== '_last' && m[k][1] === m._last) { const o = on.get(k) || { mask: 0, add: 0 }; o.mask |= 1 << i; o.add = Math.max(o.add, m[k][0]); on.set(k, o); } });
const ukMask = SERVICES.reduce((a, s, i) => s.region === UK ? a | 1 << i : a, 0);
const keep = [];
for (const [k, o] of on) {
  const b = base.get(k), d = S.det[k];
  if (!b) { if (d) keep.push(k); continue; }
  const date = b.release_date || b.first_air_date; if (!date) continue;
  const min = k[0] === 't' || o.mask & ukMask ? 5 : 30;
  if (b.vote_count >= min || (T - day(date) < 550 && b.poster_path) || (o.add && b.vote_count >= 3) || d) keep.push(k);
}
const due = keep.filter(k => { const d = S.det[k]; if (!d) return true; const age = T - d.at; return d.live ? age >= 7 : age >= (T - day(d.date || '1990-01-01') < 120 ? 14 : 180); })
  .sort((a, b) => (S.det[a] ? 1 : 0) - (S.det[b] ? 1 : 0)).slice(0, 25000);
console.log(`${keep.length} titles kept, ${due.length} need details`);
let bad = 0;
await pool(due, 16, async k => {
  const tv = k[0] === 't';
  try {
    const x = await tmdb(`/${tv ? 'tv' : 'movie'}/${k.slice(1)}`, { language: 'en-GB', append_to_response: 'credits,external_ids' });
    if (!x) return;
    const d = { at: T, title: x.title || x.name, orig: x.original_title || x.original_name, date: x.release_date || x.first_air_date || '', g: (x.genres || []).map(g => [g.id, g.name]), p: x.poster_path || '', ov: x.overview || '', lang: x.original_language, imdb: x.external_ids?.imdb_id || x.imdb_id || '', cast: (x.credits?.cast || []).slice(0, 5).map(c => c.name) };
    if (tv) {
      const se = (x.seasons || []).filter(s => s.season_number > 0 && s.air_date && s.air_date <= today).sort((a, b) => a.air_date < b.air_date ? 1 : -1)[0];
      if (se) { d.sn = se.season_number; d.sd = se.air_date; }
      d.rt = x.last_episode_to_air?.runtime || x.episode_run_time?.[0] || 0; d.live = !['Ended', 'Canceled'].includes(x.status) ? 1 : 0; d.by = (x.created_by || []).map(c => c.name).slice(0, 2);
    } else { d.rt = x.runtime || 0; d.by = (x.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name).slice(0, 2); }
    S.det[k] = d;
  } catch { bad++; }
});
if (bad) console.log(`::warning::${bad} titles had no details tonight; they will be tried again`);

// ---- 3. scores, within the free daily allowance
const pop = k => base.get(k)?.popularity || 0, live = keep.filter(k => S.det[k]);
const latest = k => { const d = S.det[k]; return day(d.sd || d.date || '1950-01-01'); };
const want = live.filter(k => S.det[k].imdb), fresh = [], stale = [];
for (const k of want) { const o = S.om[k]; if (!o) fresh.push(k); else { const young = T - latest(k) < 120, age = T - o.at; if (age >= (young ? 5 : 120)) stale.push(k); } }
const rank = k => (on.get(k).add && T - on.get(k).add < 30 ? 1e6 : 0) + (T - latest(k) < 90 ? 1e5 : 0) + pop(k);
fresh.sort((a, b) => rank(b) - rank(a)); stale.sort((a, b) => (S.om[a].at - S.om[b].at) || rank(b) - rank(a));
const share = Math.min(stale.length, Math.max(250, OMDB_DAILY - fresh.length)), queue = [...stale.slice(0, share), ...fresh].slice(0, OMDB_DAILY);
let stop = '', got = 0;
await pool(queue, 4, async k => {
  if (stop) return;
  try {
    const r = await fetch(`${OMDB}?i=${S.det[k].imdb}&apikey=${encodeURIComponent(OK)}`, { signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => null); if (!j) return;
    if (/limit/i.test(j.Error || '')) { stop = 'limit'; return; }
    if (/api key/i.test(j.Error || '')) { stop = 'key'; return; }
    if (!r.ok) return;
    if (j.Response === 'False') { if (/incorrect|not found|error getting/i.test(j.Error || '')) S.om[k] = { at: T }; return; }
    const src = n => (j.Ratings || []).find(x => x.Source === n)?.Value, num = v => { const n = parseFloat(v); return isNaN(n) ? undefined : n; };
    S.om[k] = { at: T, rt: num(src('Rotten Tomatoes')), mc: num(j.Metascore) ?? num(src('Metacritic')), im: num(j.imdbRating) }; got++;
  } catch { }
});
if (stop === 'key') { console.log('::warning::OMDb rejected the key. Check the OMDB_KEY secret, and that you clicked the activation link in their email.'); notes.push('Scores are not updating: OMDb rejected the key.'); }
console.log(`Scores fetched tonight: ${got}. Still waiting: ${want.filter(k => !S.om[k]).length}`);

// ---- 4. write the app's files
const genres = {}, items = [], shards = Array.from({ length: 64 }, () => ({}));
for (const k of live) {
  const d = S.det[k], o = on.get(k), s = S.om[k] || {}; d.g.forEach(g => genres[g[0]] = g[1]);
  items.push([k, d.title, d.date, d.sn || 0, d.sd || '', d.rt, d.g.map(g => g[0]), o.mask, d.p, s.rt ?? null, s.mc ?? null, s.im ?? null, Math.round(pop(k) * 10) / 10, o.add ? new Date(o.add * 864e5).toISOString().slice(0, 10) : '', d.lang]);
  shards[+k.slice(1) % 64][k] = [d.ov, d.by, d.cast, d.orig !== d.title ? d.orig : '', d.imdb];
  report.forEach((r, i) => { if (o.mask & 1 << i) r.n++; });
}
for (const k in S.det) if (!on.has(k) && T - S.det[k].at > 200) { delete S.det[k]; delete S.om[k]; }
fs.mkdirSync(path.join(store, 'd'), { recursive: true });
shards.forEach((x, i) => fs.writeFileSync(path.join(store, 'd', i + '.json'), JSON.stringify(x)));
fs.writeFileSync(path.join(store, 'data.json'), JSON.stringify({ updated: new Date().toISOString(), start: S.start, checked: want.filter(k => S.om[k]).length, total: want.length, notes, genres, services: report, items }));
fs.writeFileSync(sf, zlib.gzipSync(JSON.stringify(S)));
console.log(`Done: ${items.length} titles in the app`);
