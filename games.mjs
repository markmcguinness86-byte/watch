// PS5 games: nightly collector. Runs on GitHub, needs no packages.
// Usage: node games.mjs <store folder>. Keys come from TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET and RAPIDAPI_KEY.
// Games, art and dates come from IGDB; critic scores from OpenCritic. Without the Twitch keys it does nothing.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';

const env = k => (process.env[k] || '').trim();
const ID = env('TWITCH_CLIENT_ID'), SECRET = env('TWITCH_CLIENT_SECRET'), RK = env('RAPIDAPI_KEY');
const TWITCH = env('TWITCH_BASE') || 'https://id.twitch.tv', IGDB = env('IGDB_BASE') || 'https://api.igdb.com/v4', OC = env('OC_BASE') || 'https://opencritic-api.p.rapidapi.com';
const PS5 = 167, OC_BUDGET = +(env('OC_BUDGET') || 150), OC_SEARCHES = +(env('OC_SEARCHES') || 20), OC_GAP = +(env('OC_GAP_MS') || 400);
const store = process.argv[2] || 'store';
const today = env('TODAY') || new Date().toISOString().slice(0, 10), NOW = Date.parse(today) / 1000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Never let a key reach the log
let token = '';
const clean = s => [ID, SECRET, RK, token].filter(Boolean).reduce((a, k) => a.split(k).join('***'), String(s));

if (!ID || !SECRET) { console.log('No TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET secrets yet, so games are not collected.'); process.exit(0); }

async function ask(url, opt, tries = 4) {
  let last = 'no answer';
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(30000) });
      if (r.ok) return await r.json();
      last = 'status ' + r.status;
      if (r.status < 500 && r.status !== 429) break;
    } catch (e) { last = e.message; }
    if (i < tries - 1) await sleep(1000 * (i + 1));
  }
  throw new Error(last);
}

// ---- IGDB: every PS5 game worth showing
token = (await ask(`${TWITCH}/oauth2/token?client_id=${encodeURIComponent(ID)}&client_secret=${encodeURIComponent(SECRET)}&grant_type=client_credentials`, { method: 'POST' })
  .catch(e => { console.log('::error::Twitch did not accept the keys (' + clean(e.message) + '). Check the two TWITCH secrets.'); process.exit(1); })).access_token;
const igdb = async (end, body) => { await sleep(260); return ask(`${IGDB}/${end}`, { method: 'POST', headers: { 'client-id': ID, authorization: 'Bearer ' + token, accept: 'application/json' }, body }); };
async function every(end, fields, where) {
  const out = [];
  for (let offset = 0; offset < 40000; offset += 500) {
    const page = await igdb(end, `fields ${fields}; where ${where}; sort id asc; limit 500; offset ${offset};`);
    out.push(...page);
    if (page.length < 500) break;
  }
  return out;
}
const raw = await every('games', 'name,summary,first_release_date,cover.image_id,genres.name,aggregated_rating,aggregated_rating_count,total_rating_count,hypes,similar_games,game_type,release_dates.date,release_dates.platform,release_dates.release_region,involved_companies.developer,involved_companies.company.name,videos.video_id', `platforms = (${PS5}) & version_parent = null`);
let hours = {};
try { for (const t of await every('game_time_to_beats', 'game_id,normally', 'normally > 0')) hours[t.game_id] = Math.max(1, Math.round(t.normally / 3600)); }
catch (e) { console.log('::warning::No game lengths tonight: ' + clean(e.message)); }

// Add-ons, bundles, mods and the like are not games of their own
const EXTRA = [1, 2, 3, 5, 6, 7, 12, 13, 14];
const iso = n => n ? new Date(n * 1000).toISOString().slice(0, 10) : '';
// The PS5 date in Europe, or worldwide, or failing that the earliest PS5 date
const ps5Date = g => {
  const d = (g.release_dates || []).filter(r => r.date && (r.platform?.id ?? r.platform) === PS5);
  const region = r => r.release_region?.id ?? r.release_region;
  const pick = [1, 8].map(n => d.filter(r => region(r) === n)).find(l => l.length) || d;
  return iso(pick.length ? Math.min(...pick.map(r => r.date)) : g.first_release_date);
};
const items = [];
for (const g of raw) {
  if (!g.name || EXTRA.includes(g.game_type?.id ?? g.game_type)) continue;
  const d = ps5Date(g), age = d ? (NOW - Date.parse(d) / 1000) / 86400 : null;
  const known = g.aggregated_rating_count > 0 || g.total_rating_count >= 3 || g.hypes >= 3;
  if (!known && !(g.cover && age !== null && age < 120 && age > -200)) continue;
  items.push({
    id: g.id, n: g.name, d, c: g.cover?.image_id || '', g: (g.genres || []).map(x => x.name),
    ar: g.aggregated_rating ? Math.round(g.aggregated_rating) : null, arc: g.aggregated_rating_count || 0,
    pop: (g.total_rating_count || 0) + (g.hypes || 0), h: hours[g.id] || 0, sim: g.similar_games || [],
    dev: (g.involved_companies || []).filter(c => c.developer).map(c => c.company?.name).filter(Boolean).slice(0, 2),
    sum: (g.summary || '').length > 500 ? g.summary.slice(0, 497).replace(/\s+\S*$/, '') + '…' : g.summary || '',
    v: g.videos?.[0]?.video_id || ''
  });
}
const file = path.join(store, 'games.json');
const before = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)).items.length : 0;
if (!items.length || (before > 200 && items.length < before * .6)) { console.log(`::warning::IGDB returned only ${items.length} games, so last night's list is kept.`); process.exit(0); }

// ---- OpenCritic scores, kept from night to night because the free plan is small
const sf = path.join(store, 'games-state.json.gz');
const S = fs.existsSync(sf) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(sf))) : { oc: {}, skip: 0, tried: {} };
const plain = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’™®]/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const byName = new Map();
for (const x of items) { const k = plain(x.n); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(x); }
// Same name, and released within about a year of each other when both dates are known
const match = o => (byName.get(plain(o.name || '')) || []).find(x => !x.d || !o.firstReleaseDate || Math.abs(Date.parse(x.d) - Date.parse(o.firstReleaseDate)) < 400 * 864e5);
const keep = (x, o) => { if (o.topCriticScore > 0) S.oc[x.id] = { id: o.id, s: Math.round(o.topCriticScore), n: o.numReviews || o.numTopCriticReviews || 0, url: /^https:\/\/opencritic\.com\//.test(o.url || '') ? o.url : '' }; };
let used = 0, stop = '';
const oc = async p => {
  if (stop || used >= OC_BUDGET) return null;
  used++; await sleep(OC_GAP);
  try { return await ask(OC + p, { headers: { 'x-rapidapi-key': RK, 'x-rapidapi-host': 'opencritic-api.p.rapidapi.com' } }, 2); }
  catch (e) { stop = clean(e.message); return null; }
};
if (RK) {
  // The list of PS5 games, 20 at a time: the newest every night, then further back from where it stopped
  let listed = 0;
  const page = async skip => { const j = await oc(`/game?platforms=ps5&sort=date&order=desc&skip=${skip}`); if (!Array.isArray(j)) return null; for (const o of j) { const x = match(o); if (x) { keep(x, o); listed++; } } return j.length; };
  for (let p = 0; p < 5; p++) if (!await page(p * 20)) break;
  S.skip ||= 100;
  while (used < OC_BUDGET && !stop) { const n = await page(S.skip); if (n === null) break; if (!n) { S.skip = 100; break; } S.skip += 20; }
  // If the list cannot be read, look games up one at a time, best known first
  if (!listed) {
    stop = '';
    const want = items.filter(x => !S.oc[x.id] && x.d && x.d <= today && NOW - (S.tried[x.id] || 0) > 30 * 86400).sort((a, b) => b.pop - a.pop).slice(0, OC_SEARCHES);
    for (const x of want) {
      const found = await oc('/game/search?criteria=' + encodeURIComponent(x.n));
      if (!Array.isArray(found)) break;
      const hit = found.find(o => plain(o.name) === plain(x.n));
      const o = hit && await oc('/game/' + hit.id);
      S.tried[x.id] = NOW;
      if (o) keep(x, o);
    }
  }
  console.log(`OpenCritic: ${used} requests used, ${listed} games matched from the list${stop ? ', stopped: ' + stop : ''}`);
} else console.log('::warning::No RAPIDAPI_KEY secret yet, so games only have the IGDB critic average.');

for (const x of items) { const o = S.oc[x.id]; if (o) { x.os = o.s; x.on = o.n; x.ou = o.url || (o.id ? `https://opencritic.com/game/${o.id}/-` : ''); } }
fs.mkdirSync(store, { recursive: true });
fs.writeFileSync(file, JSON.stringify({ v: 1, updated: new Date().toISOString(), items }));
fs.writeFileSync(sf, zlib.gzipSync(JSON.stringify(S)));
console.log(`Done: ${items.length} PS5 games, ${items.filter(x => x.os).length} with an OpenCritic score`);
