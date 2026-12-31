// What to watch: nightly collector. Runs on GitHub, needs no packages.
// Usage: node collect.mjs <store folder>. Keys come from TMDB_KEY, MDBLIST_KEY and OMDB_KEY.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';

const GLOBAL = 'IT', UK = 'GB', US = 'US';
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
  // Services Mark does not have. Only add to the end: the app relies on the order.
  { k: 'hbo', name: 'HBO Max', region: US, other: 1, ids: [1899], re: /^(hbo )?max$/i },
  { k: 'hulu', name: 'Hulu', region: US, other: 1, ids: [15], re: /^hulu$/i },
  { k: 'peacock', name: 'Peacock', region: US, other: 1, ids: [386, 387], re: /^peacock( premium( plus)?)?$/i },
  { k: 'starz', name: 'Starz', region: US, other: 1, ids: [43], re: /^starz$/i },
  { k: 'amc', name: 'AMC+', region: US, other: 1, ids: [526], re: /^amc( ?\+| plus)$/i },
  { k: 'mgm', name: 'MGM+', region: US, other: 1, ids: [34], re: /^mgm( ?\+| plus)$/i },
  { k: 'britbox', name: 'BritBox', region: US, other: 1, ids: [151], re: /^britbox$/i },
  { k: 'criterion', name: 'Criterion Channel', region: US, other: 1, ids: [258], re: /^(the )?criterion channel$/i },
  { k: 'now', name: 'Now', region: UK, other: 1, ids: [39], re: /^now( tv)?( cinema)?$/i },
  { k: 'mubi', name: 'MUBI', region: UK, other: 1, ids: [11], re: /^mubi$/i },
];
// Shops inside the Prime Video and Apple TV apps, where films and series can be rented or bought.
// Only add to the end: the app relies on the order.
const STORES = [GLOBAL, UK, US].flatMap(region => [{ k: 'prime', name: 'Prime Video', id: 10, region }, { k: 'apple', name: 'Apple TV', id: 2, region }]);
const RANGES = [['1900-01-01','1969-12-31'],['1970-01-01','1989-12-31'],['1990-01-01','1999-12-31'],['2000-01-01','2006-12-31'],['2007-01-01','2011-12-31'],['2012-01-01','2015-12-31'],['2016-01-01','2018-12-31'],['2019-01-01','2020-12-31'],['2021-01-01','2022-12-31'],['2023-01-01','2024-12-31'],['2025-01-01','2099-12-31']];
const OMDB_DAILY = +(process.env.OMDB_DAILY || 950);
const TMDB = process.env.TMDB_BASE || 'https://api.themoviedb.org/3';
const OMDB = process.env.OMDB_BASE || 'https://www.omdbapi.com/';
const store = process.argv[2] || 'store';
const TK = (process.env.TMDB_KEY || '').trim(), OK = (process.env.OMDB_KEY || '').trim(), MK = (process.env.MDBLIST_KEY || '').trim();
const MDB = process.env.MDB_BASE || 'https://api.mdblist.com';
const today = process.env.TODAY || new Date().toISOString().slice(0, 10);
const day = d => Math.floor(Date.parse(d) / 864e5), T = day(today);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = m => { console.log('::error::' + m); process.exit(1); };
if (!TK || (!OK && !MK)) {
  const m = `Missing secret: ${[!TK && 'TMDB_KEY', !OK && !MK && 'MDBLIST_KEY'].filter(Boolean).join(' and ')}. Add it under Settings > Secrets and variables > Actions, then run this again.`;
  if (process.env.EVENT === 'push') { console.log('::warning::' + m); process.exit(0); }
  fail(m);
}
// Never let a key reach the log
const clean = s => [TK, OK, MK].filter(Boolean).reduce((a, k) => a.split(k).join('***'), String(s));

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
let S = { start: today, seen: {}, det: {}, om: {}, md: {}, low: {} };
if (fs.existsSync(sf)) S = JSON.parse(zlib.gunzipSync(fs.readFileSync(sf)));
S.md ||= {};

// ---- 1. what is on each service
const TYPES = ['movie', 'tv'], provs = {}, notes = [], base = new Map(), report = [];
for (const rg of [GLOBAL, UK, US]) for (const t of TYPES) provs[rg + t] = (await tmdb(`/watch/providers/${t}`, { watch_region: rg }))?.results || [];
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
  report.push({ k: s.k, name: s.name, uk: s.region === UK ? 1 : 0, r: s.region, other: s.other || 0, n: 0 });
  console.log(`${s.name}: ${n} titles${ok ? '' : ' (not used)'}`);
}
// Rent or buy: well-known titles, plus anything from the last 18 months that a few people have rated
S.rent ||= {};
const recent = new Date((T - 550) * 864e5).toISOString().slice(0, 10);
for (const s of STORES) {
  const id = s.k + s.region, old = S.rent[id], found = {}; let ok = true;
  try {
    const jobs = [], sweeps = [];
    for (const t of TYPES) for (const r of [...RANGES.map(r => [...r, 100]), [recent, '2099-12-31', 5]]) sweeps.push([t, r]);
    const get = async (t, r, page) => {
      const f = t === 'movie' ? 'primary_release_date' : 'first_air_date';
      const j = await tmdb(`/discover/${t}`, { language: 'en-GB', watch_region: s.region, with_watch_providers: s.id, with_watch_monetization_types: 'rent|buy', include_adult: 'false', sort_by: f + '.desc', [f + '.gte']: r[0], [f + '.lte']: r[1], 'vote_count.gte': r[2], page });
      for (const x of j?.results || []) { const k = t[0] + x.id; found[k] = 1; if (!base.has(k)) base.set(k, x); }
      return Math.min(500, j?.total_pages || 1);
    };
    for (const [t, r] of sweeps) { const n = await get(t, r, 1); for (let p = 2; p <= n; p++) jobs.push([t, r, p]); }
    await pool(jobs, 12, j => get(...j));
  } catch (e) { ok = false; console.log(`::warning::${s.name} shop (${s.region}): ${clean(e.message)}`); }
  const n = Object.keys(found).length;
  if (!n || (old && n < old.ks.length * .6 && T - old.at < 3)) ok = false;
  if (ok) S.rent[id] = { at: T, ks: Object.keys(found) };
  console.log(`${s.name} shop (${s.region}): ${n} titles to rent or buy${ok ? '' : ' (not used)'}`);
}
if (!Object.keys(S.seen).length) fail('No service returned any titles.');

// ---- 2. choose the titles worth showing, and fill in the details
const on = new Map();
SERVICES.forEach((s, i) => { const m = S.seen[s.k]; if (m) for (const k in m) if (k !== '_last' && m[k][1] === m._last) { const o = on.get(k) || { mask: 0, add: 0, add2: 0 }; o.mask |= 1 << i; const f = s.other ? 'add2' : 'add'; o[f] = Math.max(o[f], m[k][0]); on.set(k, o); } });
STORES.forEach((s, i) => { const v = S.rent[s.k + s.region]; if (v && T - v.at < 21) for (const k of v.ks) { const o = on.get(k) || { mask: 0, add: 0, add2: 0 }; o.buy = (o.buy || 0) | 1 << i; on.set(k, o); } });
const ukMask = SERVICES.reduce((a, s, i) => s.region === UK && !s.other ? a | 1 << i : a, 0);
const keep = [];
for (const [k, o] of on) {
  const b = base.get(k), d = S.det[k];
  if (!b) { if (d) keep.push(k); continue; }
  const date = b.release_date || b.first_air_date; if (!date) continue;
  const min = k[0] === 't' || o.mask & ukMask ? 5 : 30;
  if (o.buy || b.vote_count >= min || (T - day(date) < 550 && b.poster_path) || ((o.add || o.add2) && b.vote_count >= 3) || d) keep.push(k);
}
const due = keep.filter(k => { const d = S.det[k]; if (!d || d.yt === undefined || d.bd === undefined || (k[0] === 't' && !d.ss)) return true; const age = T - d.at; return d.live ? age >= 7 : age >= (T - day(d.date || '1990-01-01') < 120 ? 14 : 180); })
  .sort((a, b) => (S.det[a] ? 1 : 0) - (S.det[b] ? 1 : 0)).slice(0, 32000);
console.log(`${keep.length} titles kept, ${due.length} need details`);
let bad = 0;
await pool(due, 16, async k => {
  const tv = k[0] === 't';
  try {
    const x = await tmdb(`/${tv ? 'tv' : 'movie'}/${k.slice(1)}`, { language: 'en-GB', append_to_response: 'credits,external_ids,videos,recommendations', include_video_language: 'en,null' });
    if (!x) return;
    const d = { at: T, title: x.title || x.name, orig: x.original_title || x.original_name, date: x.release_date || x.first_air_date || '', g: (x.genres || []).map(g => [g.id, g.name]), p: x.poster_path || '', ov: x.overview || '', lang: x.original_language, imdb: x.external_ids?.imdb_id || x.imdb_id || '', cast: (x.credits?.cast || []).slice(0, 5).map(c => c.name) };
    const vs = (x.videos?.results || []).filter(v => v.site === 'YouTube' && /^(Trailer|Teaser)$/.test(v.type) && /^[\w-]{6,20}$/.test(v.key)), vr = v => (v.type === 'Trailer' ? 4 : 0) + (v.official ? 2 : 0) + (/season|clip/i.test(v.name || '') ? 0 : 1);
    d.bd = x.backdrop_path || '';
    d.yt = vs.sort((a, b) => vr(b) - vr(a))[0]?.key || '';
    d.rec = (x.recommendations?.results || []).filter(r => !r.media_type || r.media_type === (tv ? 'tv' : 'movie')).slice(0, 20).map(r => r.id);
    if (tv) {
      const se = (x.seasons || []).filter(s => s.season_number > 0 && s.air_date && s.air_date <= today).sort((a, b) => a.air_date < b.air_date ? 1 : -1)[0];
      if (se) { d.sn = se.season_number; d.sd = se.air_date; }
      d.ss = (x.seasons || []).filter(q => q.season_number > 0 && q.air_date && q.air_date <= today).map(q => [q.season_number, q.air_date.slice(0, 4), q.episode_count || 0]);
      d.rt = x.last_episode_to_air?.runtime || x.episode_run_time?.[0] || 0; d.live = !['Ended', 'Canceled'].includes(x.status) ? 1 : 0; d.by = (x.created_by || []).map(c => c.name).slice(0, 2);
    } else { d.rt = x.runtime || 0; d.by = (x.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name).slice(0, 2); }
    S.det[k] = d;
  } catch { bad++; }
});
if (bad) console.log(`::warning::${bad} titles had no details tonight; they will be tried again`);

// ---- latest episode of every series still running, for the app's alerts
S.ep ||= {};
// One file per series, d/e/<id>.json: { season: [[number, name, air date, summary]] }
const epDir = path.join(store, 'd', 'e'); fs.mkdirSync(epDir, { recursive: true });
const short = (t, max = 280) => { t = (t || '').trim(); return t.length > max ? t.slice(0, max - 3).replace(/\s+\S*$/, '') + '…' : t; };
let epBad = 0;
await pool(keep.filter(k => k[0] === 't' && S.det[k]), 12, async k => {
  const f = path.join(epDir, k.slice(1) + '.json'), have = fs.existsSync(f);
  try {
    // "0" holds each season's own description, as [season, text]; files without it are fetched again in full
    const out = have ? JSON.parse(fs.readFileSync(f)) : {}, full = !out[0];
    if (!full && S.ep[k] && !S.det[k].live) return;
    const known = (S.det[k].ss || []).map(q => q[0]), last = Math.max(0, ...known);
    // All seasons the first time; afterwards the latest one and any new one
    const want = !full ? [...new Set([last, last + 1, S.ep[k]?.[0]].filter(n => n > 0))] : (known.length ? [...known, last + 1] : [1]);
    const about = new Map(out[0] || []);
    let top;
    for (let i = 0; i < want.length; i += 20) {
      const x = await tmdb(`/tv/${k.slice(1)}`, { language: 'en-GB', append_to_response: want.slice(i, i + 20).map(n => 'season/' + n).join(',') });
      if (!x) return;
      top = x.last_episode_to_air;
      for (const n of want.slice(i, i + 20)) {
        const l = x['season/' + n]?.episodes, o = short(x['season/' + n]?.overview, 600);
        if (l?.length) out[n] = l.map(e => [e.episode_number, e.name || '', e.air_date || '', short(e.overview)]);
        if (o) about.set(n, o);
      }
    }
    if (top?.air_date) S.ep[k] = [top.season_number, top.episode_number, top.air_date];
    out[0] = [...about];
    fs.writeFileSync(f, JSON.stringify(out));
  } catch { epBad++; }
});
if (epBad) console.log(`::warning::${epBad} series had no episode details tonight; they will be tried again`);

// ---- 3. scores
const pop = k => base.get(k)?.popularity || 0, live = keep.filter(k => S.det[k]);
const latest = k => { const d = S.det[k]; return day(d.sd || d.date || '1950-01-01'); };
// MDBList: 100 titles per request, with review counts and page addresses
let mstop = '', mreq = 0, mleft = Infinity;
async function mdb(tv, ks) {
  if (mstop || !ks.length) return;
  if (mreq >= 600 || mleft < 20) { mstop = 'limit'; return; }
  let r;
  for (let i = 0; i < 4; i++) {
    mreq++;
    try { r = await fetch(`${MDB}/tmdb/${tv ? 'show' : 'movie'}/?apikey=${encodeURIComponent(MK)}`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'what-to-watch personal app' }, body: JSON.stringify({ ids: ks.map(k => k.slice(1)) }), signal: AbortSignal.timeout(60000) }); } catch { r = null; await sleep(2000 * (i + 1)); continue; }
    const left = parseInt(r.headers.get('x-ratelimit-remaining')); if (!isNaN(left)) mleft = left;
    if (r.status === 401 || r.status === 403) { mstop = 'key'; return; }
    if (r.status === 429) { const t = await r.text(); if (/daily/i.test(t) || mleft < 1) { mstop = 'limit'; return; } await sleep(Math.min(+r.headers.get('retry-after') || 30, 310) * 1000); continue; }
    if (r.status >= 500) { await sleep(2000 * (i + 1)); continue; }
    break;
  }
  const j = r?.ok ? await r.json().catch(() => null) : null, list = Array.isArray(j) ? j : null;
  if (!list) {
    if (/key/i.test(j?.error || '')) { mstop = 'key'; return; }
    if (ks.length > 25) { const h = ks.length >> 1; await mdb(tv, ks.slice(0, h)); await mdb(tv, ks.slice(h)); } else console.log(`::warning::MDBList skipped ${ks.length} titles (${r?.status || 'no answer'})`);
    return;
  }
  const seen = {}; for (const x of list) if (x?.ids?.tmdb != null) seen[x.ids.tmdb] = x;
  for (const k of ks) {
    const x = seen[k.slice(1)], e = { at: T };
    for (const q of x?.ratings || []) { const f = q.source === 'tomatoes' ? 'rt' : q.source === 'metacritic' ? 'mc' : ''; if (!f) continue; if (q.value > 0 || (q.value === 0 && q.votes)) { e[f] = Math.round(q.value); if (q.votes) e[f + 'n'] = q.votes; } if (q.url) e[f + 'u'] = String(q.url); }
    S.md[k] = e;
  }
  await sleep(+(process.env.MGAP_MS || 700));
}
if (MK) {
  const young = k => T - latest(k) < 150, need = live.filter(k => !S.md[k] || T - S.md[k].at >= (young(k) ? 1 : 10)).sort((a, b) => (S.md[a]?.at || 0) - (S.md[b]?.at || 0) || pop(b) - pop(a));
  const q = [false, true].map(tv => need.filter(k => (k[0] === 't') === tv)), jobs = [];
  for (let i = 0; i < Math.max(q[0].length, q[1].length); i += 100) for (const t of [0, 1]) if (q[t][i]) jobs.push([!!t, q[t].slice(i, i + 100)]);
  for (const [tv, ks] of jobs) await mdb(tv, ks);
  console.log(`MDBList: ${need.length} titles to check, ${mreq} requests used${mstop ? ', stopped: ' + mstop : ''}`);
  if (mstop === 'key') { console.log('::warning::MDBList rejected the key. Check the MDBLIST_KEY secret.'); notes.push('Scores are not updating: MDBList rejected the key.'); }
} else { console.log('::warning::No MDBLIST_KEY secret yet, so scores come from OMDb, which has very few for TV.'); notes.push('TV scores will appear once the MDBList key is added.'); }

// OMDb is only the fallback
const omdbOn = OK && (!MK || mstop === 'key'), want = live.filter(k => S.det[k].imdb), fresh = [], stale = [];
for (const k of want) { const o = S.om[k]; if (!o) fresh.push(k); else { const young = T - latest(k) < 120, age = T - o.at; if (age >= (young ? 5 : 120)) stale.push(k); } }
const rank = k => (on.get(k).add && T - on.get(k).add < 30 ? 1e6 : 0) + (T - latest(k) < 90 ? 1e5 : 0) + pop(k);
fresh.sort((a, b) => rank(b) - rank(a)); stale.sort((a, b) => (S.om[a].at - S.om[b].at) || rank(b) - rank(a));
const share = Math.min(stale.length, Math.max(250, OMDB_DAILY - fresh.length)), queue = [...stale.slice(0, share), ...fresh].slice(0, omdbOn ? OMDB_DAILY : 0);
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
if (omdbOn) console.log(`OMDb scores fetched tonight: ${got}`);
const has = live.filter(k => S.md[k]), cov = tv => { const l = has.filter(k => (k[0] === 't') === tv); return `${l.filter(k => S.md[k].rt != null).length} Rotten Tomatoes and ${l.filter(k => S.md[k].mc != null).length} Metacritic from ${l.length}`; };
if (MK) console.log(`Films: ${cov(false)}. TV: ${cov(true)}.`);

// ---- 4. write the app's files
const genres = {}, items = [], shards = Array.from({ length: 256 }, () => ({}));
for (const k of live) {
  const d = S.det[k], o = on.get(k), m = S.md[k] || {}, s = { rt: m.rt ?? S.om[k]?.rt, mc: m.mc ?? S.om[k]?.mc }, iso = n => n ? new Date(n * 864e5).toISOString().slice(0, 10) : ''; d.g.forEach(g => genres[g[0]] = g[1]);
  items.push([k, d.title, d.date, d.sn || 0, d.sd || '', d.rt, d.g.map(g => g[0]), o.mask, d.p, s.rt ?? null, s.mc ?? null, null, Math.round(pop(k) * 10) / 10, iso(o.add), d.lang, iso(o.add2), m.rtn || 0, m.mcn || 0, m.rtu || '', m.mcu || '', o.buy || 0, S.ep[k] || null, d.orig && d.orig !== d.title ? d.orig : '']);
  shards[+k.slice(1) % 256][k] = [d.ov, d.by, d.cast, d.orig !== d.title ? d.orig : '', d.imdb, d.yt || '', d.rec || [], d.ss || [], d.bd || ''];
  report.forEach((r, i) => { if (o.mask & 1 << i) r.n++; });
}
for (const k in S.det) if (!on.has(k) && T - S.det[k].at > 200) { delete S.det[k]; delete S.om[k]; delete S.md[k]; }
fs.mkdirSync(path.join(store, 'd'), { recursive: true });
shards.forEach((x, i) => fs.writeFileSync(path.join(store, 'd', i + '.json'), JSON.stringify(x)));
fs.writeFileSync(path.join(store, 'data.json'), JSON.stringify({ v: 2, shards: 256, extras: 1, updated: new Date().toISOString(), start: S.start, checked: live.filter(k => S.md[k] || S.om[k]).length, total: live.length, notes, genres, services: report, stores: STORES.map(s => ({ k: s.k, name: s.name, r: s.region })), items }));
fs.writeFileSync(sf, zlib.gzipSync(JSON.stringify(S)));
console.log(`Done: ${items.length} titles in the app, ${items.filter(i => !i[7]).length} of them only to rent or buy`);
