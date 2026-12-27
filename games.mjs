// PS5 games: nightly collector. Runs on GitHub, needs no packages.
// Usage: node games.mjs <store folder>. Keys come from TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET and RAPIDAPI_KEY.
// Games, art and dates come from IGDB; critic scores from OpenCritic; the PS Plus lists from playstation.com.
// Without the Twitch keys it does nothing.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';

const env = k => (process.env[k] || '').trim();
const ID = env('TWITCH_CLIENT_ID'), SECRET = env('TWITCH_CLIENT_SECRET'), RK = env('RAPIDAPI_KEY');
const TWITCH = env('TWITCH_BASE') || 'https://id.twitch.tv', IGDB = env('IGDB_BASE') || 'https://api.igdb.com/v4', OC = env('OC_BASE') || 'https://opencritic-api.p.rapidapi.com';
const PSPLUS = env('PSPLUS_BASE') || 'https://www.playstation.com', PS4 = 48, PS5 = 167, OC_DAILY = Math.min(90, +(env('OC_DAILY') || 90)), OC_GAP = +(env('OC_GAP_MS') || 400);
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
const FIELDS = 'name,summary,first_release_date,cover.image_id,artworks.image_id,screenshots.image_id,genres.name,aggregated_rating,aggregated_rating_count,total_rating_count,hypes,similar_games,game_type,release_dates.date,release_dates.platform,release_dates.release_region,involved_companies.developer,involved_companies.company.name,videos.video_id';
const raw = await every('games', FIELDS, `platforms = (${PS5}) & version_parent = null`);

// Add-ons, bundles, mods and the like are not games of their own
const EXTRA = [1, 2, 3, 5, 6, 7, 12, 13, 14];
// ---- PS Plus Premium: Sony's own lists for the UK, where the account is. A game can be on several; the first one listed wins
const sf = path.join(store, 'games-state.json.gz');
const S = fs.existsSync(sf) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(sf))) : { oc: {}, skip: 0 };
S.plus ||= {}; S.added ||= {};
const LISTS = [['extra', 'plus-games-list'], ['classics', 'plus-classics-list'], ['ubisoft', 'ubisoft-classics-list'], ['monthly', 'plus-monthly-games-list']];
const first = !Object.keys(S.added).length;
for (const [k, name] of LISTS) {
  try {
    const j = await ask(`${PSPLUS}/bin/imagic/gameslist?locale=en-gb&categoryList=${name}`, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0' } });
    const l = j.flatMap(b => b.games || []).filter(g => g.name && g.conceptId && (g.device || []).some(d => d === 'PS5' || d === 'PS4'))
      .map(g => ({ id: g.conceptId, n: g.nameEn || g.name, ps5: g.device.includes('PS5'), img: g.imageUrl || '', url: g.conceptUrl || '', g: [...new Set(g.genre || [])] }));
    // The feed has been known to come back cut short, so a sharp drop keeps the last good list
    const had = S.plus[k]?.length || 0;
    if (!l.length || (had > 40 && l.length < had * .7)) console.log(`::warning::PS Plus ${k}: only ${l.length} games came back, so the last good list is kept.`);
    else S.plus[k] = l;
  } catch (e) { console.log(`::warning::PS Plus ${k} could not be read (${clean(e.message)}), so the last good list is kept.`); }
}
const catalogue = new Map();
for (const [k] of LISTS) for (const g of S.plus[k] || []) {
  const had = catalogue.get(g.id);
  if (!had) catalogue.set(g.id, { ...g, tier: k }); else had.ps5 ||= g.ps5;
  S.added[g.id] ??= first ? '' : today;
}
// Names differ between Sony and IGDB in marks, editions and platform tags
const plain = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’™®©]/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const bare = s => plain(String(s).replace(/[™®©]/g, '').replace(/\(playstation plus\)|[-–:]? *playstation ?4 edition/gi, '').replace(/\((?:ps[45][^)]*|\d{4})\)/gi, '').replace(/\bPS4\b\s*(?:&|and|\+|\/)\s*\bPS5\b|\bfor PS[45]\b|\bPS[45]\b(?: (?:version|edition))?/gi, ''))
  .replace(/ (?:(?:standard|deluxe|digital deluxe|ultimate|complete|definitive|gold|game of the year|goty|cross gen) )?edition$/, '').trim();

// Sony's lists don't say when a game joined. From now on the first night it is seen says so; these are the
// additions announced on blog.playstation.com for the weeks before that
const ANNOUNCED = {
  '2026-11-11': ['Hell Let Loose'],
  '2026-11-17': ['Death Stranding 2: On the Beach', 'Atomfall', 'Dragon Quest III HD-2D Remake', 'Soul Reaver 2', 'Freedom Wars Remastered'],
  '2026-11-24': ['Like a Dragon: Pirate Yakuza in Hawaii', 'Trepang2', 'MotoGP 26', 'Cricket 26 - The Official Game of the Ashes'],
  '2026-12-01': ["Tony Hawk's Pro Skater 3 + 4", 'Dragon Ball Xenoverse 2', 'Amnesia: The Bunker'],
  '2026-12-09': ['The Alters'],
  '2026-12-15': ['Astro Bot', 'Mass Effect Legendary Edition', 'Dynasty Warriors: Origins', 'Ratchet & Clank', 'Tetris Forever'],
  '2026-12-22': ['LEGO Party!', 'Marvel Cosmic Invasion', 'Tales of the Shire: A The Lord of the Rings Game']
};
for (const [d, names] of Object.entries(ANNOUNCED)) for (const n of names) for (const c of catalogue.values()) if (bare(c.n) === bare(n) && !S.added[c.id]) S.added[c.id] = d;

// PS4 games on PS Plus also play on a PS5
const wanted = new Set([...catalogue.values()].flatMap(g => [plain(g.n), bare(g.n)]));
const have = new Set(raw.map(g => g.id));
if (wanted.size) raw.push(...(await every('games', FIELDS, `platforms = (${PS4}) & version_parent = null`)).filter(g => g.name && !have.has(g.id) && (wanted.has(plain(g.name)) || wanted.has(bare(g.name)))).map(g => ({ ...g, ps4: 1 })));
const igdbName = new Map();
for (const g of raw) if (g.name && !EXTRA.includes(g.game_type?.id ?? g.game_type)) for (const k of new Set([plain(g.name), bare(g.name)])) { if (!igdbName.has(k)) igdbName.set(k, []); igdbName.get(k).push(g); }
const onPlus = new Map(), missing = [];
for (const c of catalogue.values()) {
  const year = +(c.n.match(/\((\d{4})\)/)?.[1] || 0);
  const found = (igdbName.get(plain(c.n)) || igdbName.get(bare(c.n)) || []).filter(g => !year || !g.first_release_date || new Date(g.first_release_date * 1000).getUTCFullYear() === year)
    .sort((a, b) => (a.ps4 || 0) - (b.ps4 || 0) || (b.total_rating_count || 0) - (a.total_rating_count || 0))[0];
  if (!found) missing.push(c); else if (!onPlus.has(found.id)) onPlus.set(found.id, c);
}
let hours = {};
try { for (const t of await every('game_time_to_beats', 'game_id,normally', 'normally > 0')) hours[t.game_id] = Math.max(1, Math.round(t.normally / 3600)); }
catch (e) { console.log('::warning::No game lengths tonight: ' + clean(e.message)); }

const iso = n => n ? new Date(n * 1000).toISOString().slice(0, 10) : '';
// The PS5 date in Europe, or worldwide, or failing that the earliest PS5 date
const ps5Date = g => {
  const d = (g.release_dates || []).filter(r => r.date && (r.platform?.id ?? r.platform) === (g.ps4 ? PS4 : PS5));
  const region = r => r.release_region?.id ?? r.release_region;
  const pick = [1, 8].map(n => d.filter(r => region(r) === n)).find(l => l.length) || d;
  return iso(pick.length ? Math.min(...pick.map(r => r.date)) : g.first_release_date);
};
const items = [];
for (const g of raw) {
  if (!g.name || EXTRA.includes(g.game_type?.id ?? g.game_type)) continue;
  const d = ps5Date(g), age = d ? (NOW - Date.parse(d) / 1000) / 86400 : null;
  const known = g.aggregated_rating_count > 0 || g.total_rating_count >= 3 || g.hypes >= 3;
  const plus = onPlus.get(g.id);
  if (!plus && (g.ps4 || !known && !(g.cover && age !== null && age < 120 && age > -200))) continue;
  items.push({
    id: g.id, n: g.name, d, c: g.cover?.image_id || '', g: (g.genres || []).map(x => x.name),
    ar: g.aggregated_rating ? Math.round(g.aggregated_rating) : null, arc: g.aggregated_rating_count || 0,
    pop: (g.total_rating_count || 0) + (g.hypes || 0), h: hours[g.id] || 0, sim: g.similar_games || [],
    dev: (g.involved_companies || []).filter(c => c.developer).map(c => c.company?.name).filter(Boolean).slice(0, 2),
    sum: (g.summary || '').length > 500 ? g.summary.slice(0, 497).replace(/\s+\S*$/, '') + '…' : g.summary || '',
    v: g.videos?.[0]?.video_id || '', w: g.artworks?.[0]?.image_id || g.screenshots?.[0]?.image_id || '',
    ...(g.ps4 ? { ps4: 1 } : {}), ...(plus ? { plus: plus.tier, pa: S.added[plus.id], pu: plus.url } : {})
  });
}
// Anything on PS Plus that IGDB does not know by that name is still listed, with Sony's picture
const nice = s => s[0] + s.slice(1).toLowerCase().replace(/_/g, ' ');
for (const c of missing) items.push({ id: -c.id, n: c.n, d: '', c: c.img, g: c.g.map(nice), ar: null, arc: 0, pop: 0, h: 0, sim: [], dev: [], sum: '', v: '', ...(c.ps5 ? {} : { ps4: 1 }), plus: c.tier, pa: S.added[c.id], pu: c.url });
const file = path.join(store, 'games.json');
const before = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)).items.length : 0;
if (!items.length || (before > 200 && items.length < before * .6)) { console.log(`::warning::IGDB returned only ${items.length} games, so last night's list is kept.`); process.exit(0); }

// ---- OpenCritic scores, kept from night to night because the free plan is small
const byName = new Map();
for (const x of items) { const k = plain(x.n); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(x); }
// Same name, and released within about a year of each other when both dates are known
const match = o => (byName.get(plain(o.name || '')) || []).find(x => !x.d || !o.firstReleaseDate || Math.abs(Date.parse(x.d) - Date.parse(o.firstReleaseDate)) < 400 * 864e5);
const keep = (x, o) => { if (o.topCriticScore > 0) S.oc[x.id] = { id: o.id, s: Math.round(o.topCriticScore), n: o.numReviews || o.numTopCriticReviews || 0, url: /^https:\/\/opencritic\.com\//.test(o.url || '') ? o.url : '' }; };
// The free OpenCritic plan allows 200 requests a day, counted by RapidAPI from the time of subscribing, and going
// over can cost money. So: at most OC_DAILY requests in any 20 hours (two such spells are the most that fit in one
// of RapidAPI's days, which keeps the total under 200 however often this is run), no searches, no retries, and
// nothing more once RapidAPI refuses or says a quota is nearly used up. The count is kept with the data.
const uf = path.join(store, 'oc-usage.json');
let U = { calls: [], notBefore: 0 };
// The allowance was used up on 27 December 2026, before this count existed
if (fs.existsSync(uf)) U = JSON.parse(fs.readFileSync(uf)); else U.notBefore = Date.parse('2026-12-28T13:00:00Z');
const now = () => env('NOW') ? Date.parse(env('NOW')) : Date.now();
const saveUsage = () => { fs.mkdirSync(store, { recursive: true }); fs.writeFileSync(uf, JSON.stringify(U)); };
U.calls = U.calls.filter(t => now() - t < 20 * 36e5);
let used = 0, stop = '';
// Every quota RapidAPI reports comes as x-ratelimit-<name>-limit, -remaining and -reset
const nearlySpent = h => {
  for (const [k, v] of h) {
    const m = k.match(/^(x-ratelimit-.+|x-rate-limit-.+)-remaining$/); if (!m) continue;
    const limit = +h.get(m[1] + '-limit'), left = +v, reset = +h.get(m[1] + '-reset') || 86400;
    if (limit > 0 && left <= Math.ceil(limit * .1)) return { what: m[1], left, limit, until: now() + reset * 1000 };
  }
};
const oc = async p => {
  if (stop) return null;
  if (now() < U.notBefore) { stop = 'waiting until ' + new Date(U.notBefore).toISOString(); return null; }
  if (U.calls.length >= OC_DAILY) { stop = `the daily allowance of ${OC_DAILY} is used`; return null; }
  U.calls.push(now()); used++; saveUsage(); await sleep(OC_GAP);
  try {
    const r = await fetch(OC + p, { headers: { 'x-rapidapi-key': RK, 'x-rapidapi-host': 'opencritic-api.p.rapidapi.com' }, signal: AbortSignal.timeout(30000) });
    const low = nearlySpent(r.headers);
    if (low) { stop = `${low.what}: ${low.left} of ${low.limit} left`; U.notBefore = low.until; }
    if (!r.ok) {
      stop = 'status ' + r.status;
      // Refused: leave it alone for a full day
      if ([401, 403, 429].includes(r.status)) U.notBefore = Math.max(U.notBefore, now() + 864e5);
      saveUsage(); return null;
    }
    saveUsage();
    return await r.json();
  } catch (e) { stop = clean(e.message); return null; }
};
if (RK) {
  // The list of PS5 games, 20 at a time: the newest every night, then further back from where it stopped
  let listed = 0;
  const page = async skip => { const j = await oc(`/game?platforms=ps5&sort=date&order=desc&skip=${skip}`); if (!Array.isArray(j)) return null; for (const o of j) { const x = match(o); if (x) { keep(x, o); listed++; } } return j.length; };
  for (let p = 0; p < 5; p++) if (!await page(p * 20)) break;
  S.skip ||= 100;
  while (!stop) { const n = await page(S.skip); if (n === null) break; if (!n) { S.skip = 100; break; } S.skip += 20; }
  saveUsage();
  console.log(`OpenCritic: ${used} requests used (${U.calls.length} in the last 20 hours), ${listed} games matched${stop ? ', stopped: ' + stop : ''}`);
} else console.log('::warning::No RAPIDAPI_KEY secret yet, so games only have the IGDB critic average.');

for (const x of items) { const o = S.oc[x.id]; if (o) { x.os = o.s; x.on = o.n; x.ou = o.url || (o.id ? `https://opencritic.com/game/${o.id}/-` : ''); } }
fs.mkdirSync(store, { recursive: true });
fs.writeFileSync(file, JSON.stringify({ v: 2, updated: new Date().toISOString(), items }));
fs.writeFileSync(sf, zlib.gzipSync(JSON.stringify(S)));
console.log(`PS Plus: ${catalogue.size} games, ${onPlus.size} matched to IGDB, ${missing.length} listed with Sony's details only`);
console.log(`Done: ${items.length} PS5 games, ${items.filter(x => x.os).length} with an OpenCritic score`);
