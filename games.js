// The Play side: PS5 games. Shares the small helpers (E, load, save, long, today, luck) with index.html.
(()=>{
const $=s=>document.querySelector(s);
let G=null,by={},GU={tab:'playing',show:'all',...load('w_gu',{})};
let undo=null,shown=40,cur=null,loading=false;
const saveU=()=>save('w_gu',GU),saveL=()=>{later();if(!save('w_games',GL))alert('This device refused to save your games. Check that Safari is not in Private Browsing.')};

// ---- what you have said about a game. s: playing, stopped, want or finished; own; i: -1 not for me; r: rating
const entry=id=>GL[id]||{};
function change(id,f){const x=by[id],l={s:'',own:0,i:0,r:0,...GL[id]};f(l);l.m=Date.now();l.t||=l.m;
  if(x)l.x={n:x.n,c:x.c,d:x.d};
  // A cleared entry is kept, so that syncing does not bring the old answer back
  GL[id]=l;saveL()}
const game=id=>by[id]||{id:+id,g:[],sim:[],...entry(id).x};
const ids=f=>Object.keys(GL).filter(k=>f(GL[k])).sort((a,b)=>GL[b].m-GL[a].m);

// ---- drawing
const score=x=>x.os??x.ar;
const sq=x=>{const v=score(x);return v==null?'<div class="m">No critic score yet</div>':`<div class="sc"><span>${x.os!=null?svg('ocl'):''}${v}<small>${x.os!=null?'OpenCritic':'Critics, via IGDB'}</small></span></div>`};
const mini=x=>{const v=score(x);return v==null?'':`<span>${x.os!=null?svg('ocl'):'★'}${v}</span>`};
const art=c=>/^https:\/\//.test(c)?c+'?w=264':`https://images.igdb.com/igdb/image/upload/t_cover_big/${c}.jpg`;
// A wide picture when there is one, or else the cover
const wide=x=>x.w?`https://images.igdb.com/igdb/image/upload/t_720p/${x.w}.jpg`:x.c?art(x.c).replace('t_cover_big/','t_720p/').replace('?w=264','?w=720'):'';
const cover=x=>x.c?`<img class="po gpo" loading="lazy" src="${E(art(x.c))}" alt="">`:'<span class="po gpo">No cover</span>';
const meta=x=>[x.d?(x.d>today()?'Due '+long(x.d):long(x.d)):x.plus?'':'Date to be announced',x.h?`about ${x.h} hours`:'',x.ps4?'PS4 version':''].filter(Boolean).join(', ');
// What a Premium membership includes
const PLUS={extra:'Game Catalogue',classics:'Classics Catalogue',ubisoft:'Ubisoft+ Classics',monthly:'Monthly game'};
const plusLine=x=>x.plus?`<div class="m"><b>PS Plus: ${PLUS[x.plus]}</b></div>`:'';
const gsayIn=(id,page)=>{const l=entry(id),on=l.s==='want';return`${page||l.s&&!on?'':`<button data-gi="${id}:1" aria-pressed="${on}">${on?'On playlist':'Add to playlist'}</button>`}<button data-gi="${id}:-1" aria-pressed="${l.i===-1}">Not for me</button>`};
const say=(id,page)=>`<div class="say">${gsayIn(id,page)}</div>`;
const told=l=>[l.s==='playing'?'Playing':l.s==='want'?'On your playlist':l.s==='finished'?'Played':l.s==='stopped'?'Stopped playing':'',l.own?(l.pp?'Claimed with PS Plus':'You own it'):'',l.i===-1?'Not for you':''].filter(Boolean).join(', ');
const stars=id=>entry(id).r?`<div class="mine"><span class="me" aria-label="Your rating ${entry(id).r} out of 10">${window.stars(entry(id).r)}</span></div>`:'';
function row(x,extra=''){const t=told(entry(x.id));
  return`<div class="row">${cover(x)}<div><button class="open" data-gk="${x.id}"><span class="t">${E(x.n)}</span></button>${stars(x.id)}<div class="m">${E(meta(x))}</div>${plusLine(x)}${x.g.length?`<div class="m">${E(x.g.slice(0,3).join(', '))}</div>`:''}${sq(x)}${t&&!extra.includes('data-gi')?`<div class="m">${E(t)}</div>`:''}${extra}</div></div>`}
const rows=(l,f=()=>'')=>`<div class="rows">${l.map(x=>row(x,f(x))).join('')}</div>`;
const note=t=>`<p class="note">${t}</p>`;

// ---- taste: your answers, spread to similar games and their genres
const weight=l=>l.i===-1?-1:l.r?(l.r>=7?(l.r-6)/2:l.r<=4?-1:0):l.s==='playing'||l.s==='want'?1:l.s==='stopped'?-.5:0;
function taste(){const rec={},why={},sum={},all={};
  for(const k in GL){const w=weight(GL[k]),x=by[k];if(!w||!x)continue;
    x.g.forEach(g=>{sum[g]=(sum[g]||0)+w;all[g]=(all[g]||0)+Math.abs(w)});
    x.sim.forEach(q=>{rec[q]=(rec[q]||0)+w;if(w>0&&(!why[q]||w>why[q][1]))why[q]=[k,w]})}
  const lean=x=>x.g.length?x.g.reduce((a,g)=>a+(sum[g]?sum[g]/(all[g]+2):0),0)/x.g.length:0;
  return{rec,why,lean,appeal:x=>Math.exp(1.5*lean(x))*Math.max(.15,1+Math.min(3,rec[x.id]||0)),
    because:id=>why[id]&&rec[id]>0&&by[why[id][0]]?`Because you picked ${by[why[id][0]].n}`:''}}

// ---- picks for Up Next
const fits=(x,t)=>t==='any'||x.h>0&&(t==='short'?x.h<=12:t==='mid'?x.h>12&&x.h<=30:x.h>30);
const good=x=>x.os!=null?x.os>=80&&(!x.on||x.on>=8):x.ar>=80&&x.arc>=5;
const out=x=>x.plus||x.d&&x.d<=today();
const since=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10),justAdded=x=>x.pa&&x.pa>=since(30);
function picks(t,round){const day=today(),key=[round,t].join(),T=taste();
  if(GU.tp?.day!==day)GU.tp={day,ks:{}};
  const free=x=>x&&out(x)&&fits(x,t)&&!['playing','finished','stopped'].includes(entry(x.id).s)&&entry(x.id).i!==-1;
  const mine=x=>{const l=entry(x.id);return l.s==='want'||l.own};
  const list=(GU.tp.ks[key]||[]).map(k=>by[k]).filter(x=>free(x)&&(mine(x)||good(x))).slice(0,5),used=new Set(list.map(x=>x.id));
  const take=(l,n)=>l.filter(x=>!used.has(x.id)).map(x=>[x,Math.pow(luck(day+round+'g'+x.id),1/((1+Math.log10(1+x.pop))**2*T.appeal(x)))]).sort((a,b)=>b[1]-a[1]).slice(0,Math.max(0,n)).forEach(([x])=>{used.add(x.id);list.push(x)});
  const pool=G.items.filter(x=>free(x)&&good(x)&&!mine(x)),plus=pool.filter(x=>x.plus);
  if(!list.length){take(Object.keys(GL).map(k=>by[k]).filter(x=>free(x)&&mine(x)),3);
    take(plus.filter(justAdded),1)}
  // What you can play without buying comes first
  take(plus,5-list.length);take(pool,5-list.length);
  const ks=list.map(x=>x.id);if(GU.tp.ks[key]?.join()!==ks.join()){GU.tp.ks[key]=ks;saveU()}
  return list.map(x=>{const l=entry(x.id);return[x,l.s==='want'?'On your playlist':l.own?(l.pp?'In your PS Plus library':'You own it'):T.because(x.id)||(justAdded(x)?'New on PS Plus':'')]})}
const status=()=>G?'':loading===404?'PS5 games appear here once the game keys are added in your GitHub repository and the update has run.':loading==='bad'?'The games could not load. Check your connection, then tap Up Next again.':'Loading games';
const rank=(x,q)=>titleMatch(tidy(x.n),tidy(q));
const guess=q=>!G.items.some(x=>rank(x,q)<9);
const scoreLine_=x=>{const v=mini(x);return v?`<span class="sl">${v}</span>`:''};
const tile=(x,cap)=>`<button class="tile" data-gk="${x.id}" aria-label="${E(x.n)}">${cover(x).replace('po gpo','po')}${scoreLine_(x)}${cap?`<small>${cap}</small>`:''}</button>`;
let deck_=null;
window.Play={status,row,rank,cover,tile,score,say,scoreLine:scoreLine_,
  listed:q=>{const n=tidy(q);return ids(l=>l.s||l.own||l.i||l.r).map(game).filter(x=>rank(x,q)<9).sort((a,b)=>rank(a,q)-rank(b,q))},
  guessed:q=>!!G&&!!tidy(q)&&guess(q),
  search:q=>{if(!G||!tidy(q))return[];const f=guess(q)?loose(tidy(q)):null;return G.items.filter(x=>f?f(tidy(x.n)):rank(x,q)<9).sort((a,b)=>rank(a,q)-rank(b,q)||b.pop-a.pop)},
  rated:()=>ids(l=>l.r).map(id=>{const x=game(id);return{n:x.n,g:x,kind:'Game',open:`data-gk="${id}"`,r:entry(id).r,c:score(x)??null}}),
  diary:()=>ids(l=>l.s==='finished'||l.rw).flatMap(id=>{const l=entry(id),x=game(id),a={g:x,open:`data-gk="${id}"`,n:x.n,r:l.r,note:l.note};return[...(l.s==='finished'&&!l.q?[{...a,at:l.w||l.m}]:[]),...(l.rw||[]).map(at=>({...a,at,again:true}))]}),
  edit:editGame,wide,owns:id=>!!entry(id).own,
  released:kind=>G?G.items.filter(x=>x.d&&x.d<=today()&&(kind==='plus'?x.plus:!x.ps4&&(kind!=='good'||good(x)))):[],
  upcoming:()=>G?G.items.filter(x=>x.d>today()):[],
  list:s=>ids(s==='hidden'?l=>l.i===-1:l=>l.s===s).map(game),at:x=>entry(x.id).m||0,mine:x=>entry(x.id).r||0,
  played:()=>ids(l=>l.s==='finished').length,
  ownedCount:()=>ids(l=>l.own).length,
  // For the charts in Stats
  library:()=>ids(l=>l.own||['playing','finished','stopped'].includes(l.s)).map(id=>{const l=entry(id);return{own:!!l.own,pp:!!l.pp,tried:['playing','finished','stopped'].includes(l.s),g:game(id).g||[]}}),
  wanted:()=>ids(l=>l.s==='want').map(game),
  load:()=>fetchGames(),playing:()=>ids(l=>l.s==='playing').map(game),
  picks:(t,round)=>G?picks(t,round):[],
  pick:([x,why],big)=>{const open=`data-gk="${x.id}"`;
    if(!big)return posterCard(cover(x),open,x.n,x.plus?'Game, PS Plus':'Game');
    const line=[meta(x),score(x)!=null?`Critics ${score(x)}`:''].filter(Boolean).join(', ');
    return heroCard(wide(x),open,x.n,`<div class="m">${E(line)}</div>${plusLine(x)}${why?`<div class="m"><b>${E(why)}</b></div>`:''}`,gsayIn(x.id))},
  owned:(id,sub)=>id==='import'?importer():mine(sub),
  page:(view,box)=>{GU.view=view||GU.view||'new';draw_(box)},
  // Recommended: close to what you liked, not yet played, and well reviewed
  recs:n=>{if(!G)return[];const T=taste(),all=G.items.filter(x=>{const e=entry(x.id);return T.rec[x.id]>0&&out(x)&&good(x)&&!e.s&&!e.i&&!e.r}).map(x=>[T.appeal(x),x]).sort((a,b)=>b[0]-a[0]).map(a=>a[1]);return window.vary(all,x=>T.why[x.id]?.[0],n).map(x=>[x,T.because(x.id)])},
  // For Discover: the best-known games you have said nothing about, and what you seem to like
  key:x=>gk(x.id),
  taste,
  deck:()=>{if(!G)return[];if(!deck_||deck_.of!==G)deck_={of:G,l:G.items.filter(x=>x.c&&x.d&&x.d<=today()).sort((a,b)=>b.pop-a.pop)};
    return deck_.l.filter(x=>{const e=entry(x.id);return!e.s&&!e.i&&!e.r&&!e.sk})},
  flick:(x,a)=>{if(a==='skip'){change(x.id,l=>{l.sk=1});return()=>change(x.id,l=>{l.sk=0})}
    const was=GL[x.id];change(x.id,l=>{if(a==='no')l.i=-1;else{l.s=a==='seen'?'finished':a==='stop'?'stopped':'want';l.i=0;if(a==='seen')l.q=1}});GU.tp=null;saveU();
    return()=>{change(x.id,l=>{Object.assign(l,{s:'',i:0,r:0,q:0},was&&{s:was.s,i:was.i,r:was.r,q:was.q})});GU.tp=null;saveU()}},
  rate:(id,v)=>change(id,l=>{l.r=v}),
  undo:()=>undo?`<p class="note">Hidden: ${E(undo.n)}. <button class="link" data-gundo>Undo</button></p>`:'',
  changed:()=>{window.refresh?.();if($('#gd').open)draw()}};

// ---- New releases
const SHOW=[['all','All'],['good','Well reviewed'],['plus','On PS Plus'],['soon','Coming soon']];
const tidy=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function found(){const q=tidy($('#gq')?.value||'');
  if(q){const f=guess(q)?loose(q):null;return G.items.filter(x=>f?f(tidy(x.n)):rank(x,q)<9).sort((a,b)=>rank(a,q)-rank(b,q)||b.pop-a.pop)}
  if(GU.show==='soon')return G.items.filter(x=>x.d>today()).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:b.pop-a.pop);
  if(GU.show==='plus')return G.items.filter(x=>x.plus).sort((a,b)=>(b.pa||'').localeCompare(a.pa||'')||(score(b)??-1)-(score(a)??-1)||b.pop-a.pop);
  return G.items.filter(x=>x.d&&x.d<=today()&&!x.ps4&&(GU.show!=='good'||good(x))).sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:b.pop-a.pop)}
function results(){const l=found();$('#gres').innerHTML=`<p class="count">${l.length.toLocaleString('en-GB')} ${l.length===1?'game':'games'}</p>${rows(l.slice(0,shown))}${l.length>shown?'<button class="btn" data-gall style="width:100%">Show more</button>':''}`}
const fresh=()=>`<input class="fld" id="gq" type="search" placeholder="Search PS5 games" aria-label="Search PS5 games" autocomplete="off" style="margin-bottom:10px">
  <div class="chips" style="margin-bottom:8px">${SHOW.map(([v,n])=>`<button data-gf="${v}" aria-pressed="${GU.show===v}">${n}</button>`).join('')}</div><div id="gres"></div>`;

// ---- Just added to PS Plus: its own list, by the day each arrived
function added(){const l=G.items.filter(x=>x.plus&&x.pa&&x.pa>=since(60)).sort((a,b)=>b.pa.localeCompare(a.pa)||(score(b)??-1)-(score(a)??-1)||b.pop-a.pop);
  const days=[...new Set(l.map(x=>x.pa))];
  return`<p class="cap">New on PS Plus in the last 60 days.</p>${days.map(d=>`<h2>${long(d)}</h2>${rows(l.filter(x=>x.pa===d),x=>entry(x.id).s?'':say(x.id))}`).join('')||note('Nothing new in the last 60 days. Additions appear here after the nightly update.')}`}

// ---- Owned and PS Plus, and the importer
// Bought games and PS Plus claims are kept in separate lists
const held={own:e=>e.own&&!e.pp,plus:e=>e.own&&e.pp};
function mine(sub){const t=held[sub]?sub:held[GU.own]?GU.own:'own',l=ids(held[t]).map(game);
  return`<div class="chips" style="margin-bottom:10px">${[['own','Owned'],['plus','PS Plus']].map(([v,n])=>`<button data-go="list" data-arg="owned:${v}" aria-pressed="${t===v}">${n}${ids(held[v]).length?' '+ids(held[v]).length:''}</button>`).join('')}</div>
  <button class="link" data-go="list" data-arg="import" style="display:block;margin-bottom:8px">Import your PlayStation games</button>
  ${t==='plus'&&l.length?'<p class="cap">Claimed with PS Plus. You can play them while your membership is active.</p>':''}
  ${l.length?(l.length>1?sortPick('lsort',U.ls||'recent'):'')+rows(sorted(l,U.ls,x=>({at:entry(x.id).m||0,mine:entry(x.id).r||0,critic:score(x),name:x.n,date:x.d}))):note(t==='own'?'Open a game and choose I own it. Owned games are offered in Tonight.':'Games you claim with PS Plus show here when you import your library.')}`}
const importer=()=>`<p class="cap">On your Mac, open <a style="color:inherit" target="_blank" rel="noopener" href="https://library.playstation.com/">library.playstation.com</a>, sign in and choose Purchased. Select everything (⌘A), copy it, and paste it here. You can paste more than once.</p>
  <textarea id="imtext" aria-label="Your game list" placeholder="Paste your list here, one game per line"></textarea><div class="bar" style="margin-top:8px"><button class="btn pri" id="imgo">Find my games</button><button class="btn" id="imfile">Choose a text file</button><input type="file" id="imf" accept=".txt,.csv,text/plain,text/csv" hidden></div>`;
function draw_(box){$('#ptitle').textContent=GU.view==='added'?'Just added':GU.show==='plus'?'On PS Plus':'Games';
  if(!G){box.innerHTML=note(status());return}
  const q=$('#gq')?.value;
  box.innerHTML=(undo?window.Play.undo():'')+(GU.view==='added'?added():fresh());
  if(GU.view!=='added'){if(q)$('#gq').value=q;results()}
  $('#gfoot').innerHTML=`Games updated ${new Date(G.updated).toLocaleString('en-GB',{weekday:'long',hour:'2-digit',minute:'2-digit'})}. PS Plus lists from PlayStation. Game data and covers from <a href="https://www.igdb.com/" target="_blank" rel="noopener">IGDB</a>. Critic scores from <a href="https://opencritic.com/" target="_blank" rel="noopener">OpenCritic</a>, or IGDB's critic average until one is found.`}
async function fetchGames(){if(G||loading===true)return;if(loading)loading=false;loading=true;
  try{await latest('games.json',j=>{G=j;by=Object.fromEntries(G.items.map(x=>[x.id,x]));loading=false;window.refresh?.()})}
  catch(e){loading=e===404?404:'bad';window.refresh?.()}}

// ---- importing the games you own from a pasted list
// Sony, shops and people write the same game differently: drop marks, platforms, prices and edition names
const pname=s=>tidy(String(s).replace(/[™®©]/g,'').replace(/[£€$] ?\d+([.,]\d\d)?/g,'').replace(/\((?:full game|game|ps[45][^)]*|\d{4}|playstation[^)]*)\)/gi,'')
  .replace(/\bPS4\b\s*(?:&|and|\+|\/|,)\s*\bPS5\b|\b(?:for )?PS[45]™?\b(?: (?:version|edition))?/gi,'').replace(/&/g,' and '))
  .replace(/ (?:(?:standard|deluxe|digital deluxe|ultimate|complete|definitive|gold|game of the year|goty|cross gen|launch|digital) )?edition$/,'').trim();
// Words from the page around the list
const PP=/^\W*ps ?plus$/i;
const NOISE=/^(\W*ps ?plus|download to console|download|downloaded|purchased \(.*\)|purchased|game library|library|recently played|my games|sort|sort by.*|filter.*|search|ps[345]|ps vita|playstation( store| network| plus)?|store|home|sign (in|out)|full game|game|free|add to (library|cart)|install|play|trophies|\d[\d\s/:.,-]*|page \d+.*|next|previous|all|date.*|total.*|order.*|transaction.*|wallet.*)$/i;
function match(text){const by_=new Map();
  for(const x of [...G.items].sort((a,b)=>(a.id<0)-(b.id<0)||(a.ps4||0)-(b.ps4||0)||b.pop-a.pop))for(const k of[tidy(x.n),pname(x.n)])if(k&&!by_.has(k))by_.set(k,x);
  const keys=[...by_.keys()].filter(k=>k.length>5).sort((a,b)=>b.length-a.length);
  const sure=new Map(),maybe=new Map(),none=new Map();
  let last=null;
  for(const line of text.split(/[\r\n]+/)){const pp=line.split('\t').some(c=>PP.test(c.trim()));if(PP.test(line.trim())){if(last)last.pp=1;continue}
    const cells=line.split(/\t|;|","|,(?=")/).map(c=>c.replace(/^["'\s]+|["'\s]+$/g,'')).filter(c=>c&&!NOISE.test(c));if(!cells.length)continue;
    const hit=cells.map(c=>by_.get(tidy(c))||by_.get(pname(c))).find(Boolean);
    if(hit){sure.set(hit.id,last={x:hit,from:cells[0],pp:pp?1:0});continue}
    const c=cells.find(v=>/\p{L}{2}/u.test(v));if(!c||c.length>90)continue;const n=pname(c),k=n&&keys.find(k=>n.startsWith(k+' ')&&!/^(\d+|[ivx]+)\b/.test(n.slice(k.length+1))); // a number after the name is a different game
    if(k)maybe.set(by_.get(k).id,last={x:by_.get(k),from:c,pp:pp?1:0});else if(n)none.set(n,last={name:c,pp:pp?1:0})}
  for(const id of sure.keys())maybe.delete(id);
  return{sure:[...sure.values()],maybe:[...maybe.values()],none:[...none.values()]}}
// A game Couch doesn't list is kept by its name, under a number of its own
const ownId=n=>{let h=0;for(const c of pname(n))h=(h*31+c.charCodeAt(0))%1e9;return-(9e9+h)};
let found_=null;
const tick=(on,v,name,small)=>`<label class="imp"><input type="checkbox" data-im="${v}" ${on?'checked':''}><span>${E(name)}${small?`<small>${E(small)}</small>`:''}</span></label>`;
function review(text){if(!G){alert('The games are still loading. Try again in a moment.');return}
  const f=found_=match(text),have=a=>[a.pp?'PS Plus':'',entry(a.x.id).own?'Already in your library':''].filter(Boolean).join(', ');
  if(!f.sure.length&&!f.maybe.length&&!f.none.length){alert('No game names found. Paste one game per line.');return}
  $('#imbody').innerHTML=`<p class="count">${f.sure.length} matched${f.maybe.length?`, ${f.maybe.length} to check`:''}${f.none.length?`, ${f.none.length} not found`:''}</p>
  ${f.sure.map((a,i)=>tick(1,'sure:'+i,a.x.n,have(a))).join('')}
  ${f.maybe.length?`<h2>Is this the one?</h2><p class="cap">Tick the ones that are right.</p>${f.maybe.map((a,i)=>tick(0,'maybe:'+i,a.x.n,'You pasted: '+a.from+(a.pp?', PS Plus':''))).join('')}`:''}
  ${f.none.length?`<h2>Not found</h2><p class="cap">Often older PS4 games. Tick any that are games to add them by name.</p>${f.none.length>1?'<button class="btn" id="imall">Tick all of these</button>':''}${f.none.map((a,i)=>tick(0,'none:'+i,a.name,a.pp?'PS Plus':'')).join('')}`:''}`;
  counted();$('#imd').showModal();$('#imbody').scrollTop=0}
const ticked_=()=>[...document.querySelectorAll('[data-im]:checked')].map(e=>e.dataset.im.split(':'));
function counted(){const n=ticked_().length;$('#imadd').textContent=n?`Add ${n} to your games`:'Nothing ticked';$('#imadd').disabled=!n}
function addOwned(){const now=Date.now(),l=ticked_();
  for(const[kind,i]of l){const a=found_[kind][+i],x=kind==='none'?{id:ownId(a.name),n:a.name,c:'',d:''}:a.x,was=GL[x.id];
    // A game you have bought stays bought, whatever PS Plus also says
    GL[x.id]={s:'',i:0,r:0,...was,own:1,pp:a.pp&&!(was?.own&&!was.pp)?1:0,t:was?.t||now,m:now,x:{n:x.n,c:x.c,d:x.d}}}
  GU.tp=null;GU.own=l.every(([k,i])=>found_[k][+i].pp)?'plus':'own';saveU();saveL();$('#imd').close();if($('#imtext'))$('#imtext').value='';window.go?.('list','owned');alert(`${l.length} game${l.length===1?'':'s'} added.`);scrollTo(0,0)}
document.addEventListener('change',async e=>{if(e.target.dataset?.im)counted();
  if(e.target.id==='imf'&&e.target.files[0]){const t=await e.target.files[0].text();e.target.value='';review(t)}});

// ---- one game
function draw(){const x=game(cur),l=entry(cur),pic=wide(x),trailer=x.v&&/^[\w-]{6,20}$/.test(x.v),v=score(x);
  const said=['playing','stopped','want','finished'].includes(l.s)||l.own||l.i===-1||l.r?'✓ '+[told(l),l.r?window.stars(l.r):''].filter(Boolean).join(' · '):'';
  $('#gd .dh h2').textContent=x.n;if($('#gdb').dataset.g!==String(x.id)){$('#gdb').dataset.g=x.id;$('#gd').classList.remove('scrolled')}
  $('#gdb').innerHTML=`<div class="banner ${pic?'pic':''}">${pic?`<img src="${E(pic)}" alt="">`:''}${trailer?`<a class="play" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${x.v}" aria-label="Watch trailer">▶</a>`:''}<div${!pic&&trailer?' style="padding-top:150px"':''}><div class="who"><div class="t">${E(x.n)}</div><p class="m">${E(meta(x))}</p>${x.g.length?`<p class="m">${E(x.g.join(', '))}</p>`:''}${x.dev?.length?`<p class="m">By <b>${E(x.dev.join(' and '))}</b></p>`:''}${stars(cur)}</div>${cover(x).replace('po gpo','po')}</div></div>
  ${plusLine(x)}${v==null?'<p class="m">No critic score yet</p>':`<div class="big"><a target="_blank" rel="noopener" href="${E(x.ou&&x.ou.startsWith('https://opencritic.com/')?x.ou:'https://opencritic.com/search?q='+encodeURIComponent(x.n))}"><span class="i">${x.os!=null?svg('ocl'):'★'}</span><span><b>${x.os!=null?'OpenCritic':'Critics, via IGDB'}</b><span class="w">${x.os!=null?'Open its reviews':'Search OpenCritic'}</span></span><span class="v">${v}</span></a></div>`}
  <button class="btn pri yb" id="gsheet">${said||'＋ Rate, played or playlist'}</button>${l.note?`<p class="unote">${E(l.note)}</p>`:''}
  ${['want','playing'].includes(l.s)?'<button class="btn wide" data-gs="stopped">Drop this game</button>':''}
  ${x.sum?`<p>${E(x.sum)}</p>`:''}
  <div class="act"><a class="btn" target="_blank" rel="noopener" href="${x.pu&&x.pu.startsWith('https://store.playstation.com/')?E(x.pu):'https://store.playstation.com/en-gb/search/'+encodeURIComponent(x.n)}">PlayStation Store</a></div>`;
  if($('#sd').open&&$('#gd').open&&!window.noting)gsheet()}
function gsheet(){const x=game(cur),l=entry(cur),a=window.act;
  $('#sbody').innerHTML=`<div class="t">${E(x.n)}</div>${scoreLine_(x).replace('class="sl"','class="sl" style="justify-content:center"')}<div class="acts six">${a('seen','Played',l.s==='finished','data-gs="finished"')}${a('watching','Playing',l.s==='playing','data-gs="playing"')}${a('stopped','Stopped',l.s==='stopped','data-gs="stopped"')}${a('want','Playlist',l.s==='want','data-gs="want"')}${a('own',l.own&&l.pp?'PS Plus':'I own it',l.own,'data-gown')}${a('no','Not for me',l.i===-1,`data-gi="${x.id}:-1"`)}</div>${window.fiveStars(l.r||0,'gr')}${window.whenBox(l,l.s==='finished',true)}<button class="btn wide" data-close>Done</button>`;
  if(!$('#sd').open)$('#sd').showModal()}
const played=l=>{if(l.s==='finished'){l.w=Date.now();delete l.q}};
function editGame(f){change(cur,f);GU.tp=null;saveU();draw();window.refresh?.()}

document.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset,dlg=$('#gd');
  if(d.gk){cur=d.gk;draw();dlg.showModal();$('#gdb').scrollTop=0;return}
  if(t.id==='gsheet'){gsheet();return}
  if(d.gi){const[id,v]=d.gi.split(':'),was={...entry(id)};
    if(v==='1'){change(id,l=>{l.s=l.s==='want'?'':'want';if(l.s)l.i=0});GU.tp=null;saveU()}
    else{undo=was.i===-1?null:{id,was,n:game(id).n,tp:JSON.parse(JSON.stringify(GU.tp||null))};change(id,l=>{l.i=l.i===-1?0:-1;if(l.i&&l.s==='want')l.s=''})}}
  else if('gundo'in d){const u=undo;undo=null;GU.tp=u.tp;saveU();change(u.id,l=>{l.i=u.was.i||0;l.s=u.was.s||''})}
  else if(d.gs){change(cur,l=>{l.s=l.s===d.gs?'':d.gs;if(l.s&&l.i===-1)l.i=0;played(l)});GU.tp=null;saveU()}
  else if('gown'in d){change(cur,l=>{l.own=l.own?0:1;l.pp=0});GU.tp=null;saveU()}
  // Rating a game you have not marked yet marks it played
  else if(d.gr)change(cur,l=>{l.r=l.r===+d.gr?0:+d.gr;if(l.r&&!['playing','finished','stopped'].includes(l.s)){l.s='finished';played(l)}});
  else if(d.gf){GU.show=d.gf;shown=40;saveU()}
  else if('gall'in d){shown+=40;results();return}
  else if(t.id==='imgo'){review($('#imtext').value);return}
  else if(t.id==='imfile'){$('#imf').click();return}
  else if(t.id==='imadd'){addOwned();return}
  else if(t.id==='imall'){document.querySelectorAll('[data-im^="none:"]').forEach(c=>c.checked=true);counted();return}
  else return;
  if(dlg.open)draw();window.refresh?.()});
let timer;document.addEventListener('input',e=>{if(e.target.id!=='gq'||!G)return;clearTimeout(timer);timer=setTimeout(()=>{shown=40;results()},150)});
window.refresh?.();fetchGames();
})();
