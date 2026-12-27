// The Play side: PS5 games. Shares the small helpers (E, load, save, long, today, luck) with index.html.
(()=>{
const $=s=>document.querySelector(s);
let G=null,by={},GL=load('w_games',{}),GU={mode:'watch',view:'next',time:'any',tab:'playing',show:'all',...load('w_gu',{})};
let round=0,undo=null,shown=40,cur=null,loading=false;
const saveU=()=>save('w_gu',GU),saveL=()=>{if(!save('w_games',GL))alert('This device refused to save your games. Check that Safari is not in Private Browsing.')};

// ---- what you have said about a game. s: playing, want or finished; own; i: 1 interested, -1 not for me; r: rating
const entry=id=>GL[id]||{};
function change(id,f){const x=by[id],l={s:'',own:0,i:0,r:0,...GL[id]};f(l);l.m=Date.now();l.t||=l.m;
  if(x)l.x={n:x.n,c:x.c,d:x.d};
  if(l.s||l.own||l.i||l.r)GL[id]=l;else delete GL[id];saveL()}
const game=id=>by[id]||{id:+id,g:[],sim:[],...entry(id).x};
const ids=f=>Object.keys(GL).filter(k=>f(GL[k])).sort((a,b)=>GL[b].m-GL[a].m);

// ---- drawing
const score=x=>x.os??x.ar;
const sq=x=>{const v=score(x);return v==null?'<div class="m">No critic score yet</div>':`<div class="sc"><span><span class="sq ${v>=75?'g':v>=60?'y':'r'}">${v}</span><small>${x.os!=null?'OpenCritic':'Critics, via IGDB'}</small></span></div>`};
const art=c=>/^https:\/\//.test(c)?c+'?w=264':`https://images.igdb.com/igdb/image/upload/t_cover_big/${c}.jpg`;
const cover=x=>x.c?`<img class="po gpo" loading="lazy" src="${E(art(x.c))}" alt="">`:'<span class="po gpo">No cover</span>';
const meta=x=>[x.d?(x.d>today()?'Due '+long(x.d):long(x.d)):x.plus?'':'Date to be announced',x.h?`about ${x.h} hours`:'',x.ps4?'PS4 version':''].filter(Boolean).join(', ');
// What a Premium membership includes
const PLUS={extra:'Game Catalogue',classics:'Classics Catalogue',ubisoft:'Ubisoft+ Classics',monthly:'Monthly game'};
const plusLine=x=>x.plus?`<div class="m"><b>PS Plus: ${PLUS[x.plus]}</b></div>`:'';
const say=id=>{const i=entry(id).i||0;return`<div class="say"><button data-gi="${id}:1" aria-pressed="${i===1}">Interested</button><button data-gi="${id}:-1" aria-pressed="${i===-1}">Not for me</button></div>`};
const told=l=>[l.s==='playing'?'Playing':l.s==='want'?'To play':l.s==='finished'?'Played':'',l.own?'You own it':'',!l.s&&l.i?(l.i>0?'You are interested':'Not for you'):'',l.r?`You gave it ${l.r}/10`:''].filter(Boolean).join(', ');
function row(x,extra=''){const t=told(entry(x.id));
  return`<div class="row">${cover(x)}<div><button class="open" data-gk="${x.id}"><span class="t">${E(x.n)}</span></button><div class="m">${E(meta(x))}</div>${plusLine(x)}${x.g.length?`<div class="m">${E(x.g.slice(0,3).join(', '))}</div>`:''}${sq(x)}${t&&!extra.includes('data-gi')?`<div class="m">${E(t)}</div>`:''}${extra}</div></div>`}
const rows=(l,f=()=>'')=>`<div class="rows">${l.map(x=>row(x,f(x))).join('')}</div>`;
const note=t=>`<p class="note">${t}</p>`;

// ---- taste: your answers, spread to similar games and their genres
const weight=l=>l.i===-1?-1:l.r?(l.r>=7?(l.r-6)/2:l.r<=4?-1:0):l.s==='playing'||l.i===1?1:l.s==='want'?.7:0;
function taste(){const rec={},why={},sum={},all={};
  for(const k in GL){const w=weight(GL[k]),x=by[k];if(!w||!x)continue;
    x.g.forEach(g=>{sum[g]=(sum[g]||0)+w;all[g]=(all[g]||0)+Math.abs(w)});
    x.sim.forEach(q=>{rec[q]=(rec[q]||0)+w;if(w>0&&(!why[q]||w>why[q][1]))why[q]=[k,w]})}
  const lean=x=>x.g.length?x.g.reduce((a,g)=>a+(sum[g]?sum[g]/(all[g]+2):0),0)/x.g.length:0;
  return{rec,why,lean,appeal:x=>Math.exp(1.5*lean(x))*Math.max(.15,1+Math.min(3,rec[x.id]||0)),
    because:id=>why[id]&&rec[id]>0&&by[why[id][0]]?`Because you picked ${by[why[id][0]].n}`:''}}

// ---- Next: what you are playing, then five to move on to
const TIMES=[['any','Anything'],['short','Short'],['mid','Medium'],['long','Long']];
const fits=(x,t)=>t==='any'||x.h>0&&(t==='short'?x.h<=12:t==='mid'?x.h>12&&x.h<=30:x.h>30);
const good=x=>x.os!=null?x.os>=80&&(!x.on||x.on>=8):x.ar>=80&&x.arc>=5;
const out=x=>x.plus||x.d&&x.d<=today();
const since=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10),justAdded=x=>x.pa&&x.pa>=since(30);
function picks(){const t=GU.time,key=[today(),round,t].join(),T=taste();
  const free=x=>x&&out(x)&&fits(x,t)&&!['playing','finished'].includes(entry(x.id).s)&&entry(x.id).i!==-1;
  const mine=x=>{const l=entry(x.id);return l.s==='want'||l.own||l.i===1};
  const list=(GU.tp?.key===key?GU.tp.ks:[]).map(k=>by[k]).filter(x=>free(x)&&(mine(x)||good(x))).slice(0,5),used=new Set(list.map(x=>x.id));
  const take=(l,n)=>l.filter(x=>!used.has(x.id)).map(x=>[x,Math.pow(luck(today()+round+'g'+x.id),1/((1+Math.log10(1+x.pop))**2*T.appeal(x)))]).sort((a,b)=>b[1]-a[1]).slice(0,Math.max(0,n)).forEach(([x])=>{used.add(x.id);list.push(x)});
  const pool=G.items.filter(x=>free(x)&&good(x)&&!mine(x)),plus=pool.filter(x=>x.plus);
  if(!list.length){take(Object.keys(GL).map(k=>by[k]).filter(x=>free(x)&&mine(x)),3);
    take(plus.filter(justAdded),1)}
  // What you can play without buying comes first
  take(plus,5-list.length);take(pool,5-list.length);
  const ks=list.map(x=>x.id);if(GU.tp?.key!==key||GU.tp.ks.join()!==ks.join()){GU.tp={key,ks};saveU()}
  return list.map(x=>{const l=entry(x.id);return[x,l.s==='want'?'On your To play list':l.own?'You own it':l.i===1?'':T.because(x.id)||(justAdded(x)?'New on PS Plus':'')]})}
function next(){const playing=ids(l=>l.s==='playing').map(game),p=picks();
  return`<h1>Next</h1>${playing.length?`<h2>Playing now</h2>${rows(playing)}`:''}
  <h2>Up next</h2><div class="chips gtimes" role="group" aria-label="How long a game?">${TIMES.map(([v,n])=>`<button data-gt="${v}" aria-pressed="${GU.time===v}">${n}</button>`).join('')}</div>
  <p class="cap" style="margin:10px 0 12px">${GU.time==='any'?'From your games, then well reviewed ones on PS Plus.':GU.time==='short'?'Up to 12 hours.':GU.time==='mid'?'13 to 30 hours.':'More than 30 hours.'}</p>
  ${undo?`<p class="note">Hidden: ${E(undo.n)}. <button class="link" data-gundo>Undo</button></p>`:''}
  ${p.length?rows(p.map(a=>a[0]),x=>{const why=p.find(a=>a[0]===x)[1];return(why?`<div class="m"><b>${E(why)}</b></div>`:'')+say(x.id)})+'<button class="btn" data-gmore style="width:100%">Show me others</button>':note('Nothing fits just now. Try another length.')}`}

// ---- New releases
const SHOW=[['all','All'],['good','Well reviewed'],['plus','On PS Plus'],['soon','Coming soon']];
const tidy=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function found(){const q=tidy($('#gq')?.value||'');
  if(q){const rank=x=>{const n=tidy(x.n);return n===q?0:n.startsWith(q)?1:n.includes(q)?2:9};return G.items.filter(x=>rank(x)<9).sort((a,b)=>rank(a)-rank(b)||b.pop-a.pop)}
  if(GU.show==='soon')return G.items.filter(x=>x.d>today()).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:b.pop-a.pop);
  if(GU.show==='plus')return G.items.filter(x=>x.plus).sort((a,b)=>(b.pa||'').localeCompare(a.pa||'')||(score(b)??-1)-(score(a)??-1)||b.pop-a.pop);
  return G.items.filter(x=>x.d&&x.d<=today()&&!x.ps4&&(GU.show!=='good'||good(x))).sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:b.pop-a.pop)}
function results(){const l=found();$('#gres').innerHTML=`<p class="count">${l.length.toLocaleString('en-GB')} ${l.length===1?'game':'games'}</p>${rows(l.slice(0,shown))}${l.length>shown?'<button class="btn" data-gall style="width:100%">Show more</button>':''}`}
const fresh=()=>`<h1>${GU.show==='plus'?'On PS Plus':'New releases'}</h1><input class="fld" id="gq" type="search" placeholder="Search PS5 games" aria-label="Search PS5 games" autocomplete="off" style="margin-bottom:10px">
  <div class="chips" style="margin-bottom:8px">${SHOW.map(([v,n])=>`<button data-gf="${v}" aria-pressed="${GU.show===v}">${n}</button>`).join('')}</div><div id="gres"></div>`;

// ---- Just added to PS Plus: its own list, by the day each arrived
function added(){const l=G.items.filter(x=>x.plus&&x.pa&&x.pa>=since(60)).sort((a,b)=>b.pa.localeCompare(a.pa)||(score(b)??-1)-(score(a)??-1)||b.pop-a.pop);
  const days=[...new Set(l.map(x=>x.pa))];
  return`<h1>Just added</h1><p class="cap">New on PS Plus in the last 60 days.</p>${days.map(d=>`<h2>${long(d)}</h2>${rows(l.filter(x=>x.pa===d),x=>entry(x.id).s?'':say(x.id))}`).join('')||note('Nothing new in the last 60 days. Additions appear here after the nightly update.')}`}

// ---- My games
const TABS=[['playing','Playing'],['want','To play'],['finished','Played'],['own','Owned'],['you','For you']];
const EMPTY={playing:'Open a game and choose Playing.',want:'Open a game and choose To play.',finished:'Open a game and choose Played. You can rate it too.',own:'Open a game and choose I own it. Owned games are offered in Next.'};
function forYou(){const T=taste();
  const top=G.items.filter(x=>T.rec[x.id]>0&&out(x)&&!entry(x.id).s&&entry(x.id).i!==-1).map(x=>[x,T.rec[x.id]*(1+(score(x)||0)/100)*Math.exp(T.lean(x))]).sort((a,b)=>b[1]-a[1]).slice(0,10).map(a=>a[0]);
  const hidden=ids(l=>l.i===-1).map(game);
  return(top.length?rows(top,x=>`<div class="m">${E(T.because(x.id))}</div>${say(x.id)}`):note('Say Interested, or rate games you have played 7 or more. Suggestions then appear here.'))+
    (hidden.length?`<details><summary>Marked Not for me (${hidden.length})</summary>${rows(hidden,x=>say(x.id))}</details>`:'')}
function mine(){const t=GU.tab,l=t==='you'?[]:ids(e=>t==='own'?e.own:e.s===t).map(game);
  return`<h1>My games</h1><div class="chips" style="margin-bottom:10px">${TABS.map(([v,n])=>`<button data-gl="${v}" aria-pressed="${t===v}">${n}</button>`).join('')}</div>
  ${t==='you'?forYou():l.length?rows(l):note(EMPTY[t])}
  <h2>Backup file</h2><p class="cap">Games are saved on this device only, so keep a backup now and then.</p><div class="bar"><button class="btn" id="gexp">Save a backup</button><button class="btn" id="gimp">Restore a backup</button><input type="file" id="gimpf" accept=".json,application/json" hidden></div>`}

function render(){
  document.querySelectorAll('[data-gm]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.gm===GU.mode));
  document.body.classList.toggle('play',GU.mode==='play');
  if(GU.mode!=='play')return;
  document.querySelectorAll('[data-gv]').forEach(b=>b.dataset.gv===GU.view?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  const box=$('#gbody');
  if(!G){box.innerHTML=`<h1>Play</h1>${note(loading===404?'PS5 games appear here once the game keys are added in your GitHub repository and the update has run.':loading==='bad'?'The games could not load. Check your connection, then tap Play again.':'Loading games')}`;$('#gfoot').textContent='';return}
  const q=$('#gq')?.value,open=box.querySelector('details')?.open;
  box.innerHTML=GU.view==='next'?next():GU.view==='new'?fresh():GU.view==='added'?added():mine();
  if(GU.view==='new'){if(q)$('#gq').value=q;results()}
  if(open&&box.querySelector('details'))box.querySelector('details').open=true;
  $('#gfoot').innerHTML=`Updated ${new Date(G.updated).toLocaleString('en-GB',{weekday:'long',hour:'2-digit',minute:'2-digit'})}. PS Plus lists from PlayStation. Game data and covers from <a href="https://www.igdb.com/" target="_blank" rel="noopener">IGDB</a>. Critic scores from <a href="https://opencritic.com/" target="_blank" rel="noopener">OpenCritic</a>, or IGDB's critic average until one is found.`}
async function fetchGames(){if(G||loading===true)return;loading=true;render();
  try{const r=await fetch('games.json');if(!r.ok)throw r.status;G=await r.json();by=Object.fromEntries(G.items.map(x=>[x.id,x]));loading=false}
  catch(e){loading=e===404?404:'bad'}render()}

// ---- one game
function draw(){const x=game(cur),l=entry(cur),btn=(a,v,n)=>`<button class="btn ${a?'pri':''}" ${v} aria-pressed="${!!a}">${n}</button>`;
  $('#gdb').innerHTML=`<div class="top">${cover(x)}<div><div class="t">${E(x.n)}</div><p class="m" style="margin-top:6px">${E(meta(x))}</p>${x.g.length?`<p class="m">${E(x.g.join(', '))}</p>`:''}${x.dev?.length?`<p class="m">${E(x.dev.join(' and '))}</p>`:''}</div></div>
  ${plusLine(x)}${sq(x)}${say(cur)}
  <div class="act">${btn(l.s==='playing','data-gs="playing"','Playing')}${btn(l.s==='want','data-gs="want"','To play')}${btn(l.s==='finished','data-gs="finished"','Played')}${btn(l.own,'data-gown','I own it')}</div>
  ${l.s==='finished'||l.r?`<div style="margin-top:16px"><span class="lb" style="margin:0">Your rating</span><div class="rate">${[1,2,3,4,5,6,7,8,9,10].map(n=>`<button data-gr="${n}" aria-label="${n} out of 10" aria-pressed="${l.r===n}">${n}</button>`).join('')}</div></div>`:''}
  ${x.sum?`<p>${E(x.sum)}</p>`:''}
  <div class="act">${x.v&&/^[\w-]{6,20}$/.test(x.v)?`<a class="btn" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${x.v}">Watch trailer</a>`:''}<a class="btn" target="_blank" rel="noopener" href="${x.pu&&x.pu.startsWith('https://store.playstation.com/')?E(x.pu):'https://store.playstation.com/en-gb/search/'+encodeURIComponent(x.n)}">PlayStation Store</a>${x.ou&&x.ou.startsWith('https://opencritic.com/')?`<a class="btn" target="_blank" rel="noopener" href="${E(x.ou)}">OpenCritic reviews</a>`:''}</div>`}

document.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset,dlg=$('#gd');
  if(d.gm){GU.mode=d.gm;saveU();render();scrollTo(0,0);if(d.gm==='play'){if(loading==='bad'||loading===404)loading=false;fetchGames()}return}
  if(d.gv){GU.view=d.gv;shown=40;undo=null;saveU();render();scrollTo(0,0);return}
  if(d.gk){cur=d.gk;draw();dlg.showModal();$('#gdb').scrollTop=0;return}
  if(d.gi){const[id,v]=d.gi.split(':'),i=entry(id).i===+v?0:+v;undo=i===-1?{id,was:entry(id).i||0,n:game(id).n,tp:GU.tp}:null;change(id,l=>l.i=i)}
  else if('gundo'in d){const u=undo;undo=null;GU.tp=u.tp;saveU();change(u.id,l=>l.i=u.was)}
  else if(d.gs){change(cur,l=>{l.s=l.s===d.gs?'':d.gs;if(l.s&&l.i===-1)l.i=0});GU.tp=null;saveU()}
  else if('gown'in d){change(cur,l=>l.own=l.own?0:1);GU.tp=null;saveU()}
  else if(d.gr)change(cur,l=>l.r=l.r===+d.gr?0:+d.gr);
  else if(d.gt){GU.time=d.gt;undo=null;saveU()}
  else if('gmore'in d){round++;undo=null;render();scrollTo(0,0);return}
  else if(d.gf){GU.show=d.gf;shown=40;saveU()}
  else if(d.gl){GU.tab=d.gl;saveU()}
  else if('gall'in d){shown+=40;results();return}
  else if(t.id==='gexp'){const f=new File([JSON.stringify({games:GL})],'ps5-games-backup.json',{type:'application/json'});if(navigator.canShare?.({files:[f]})&&matchMedia('(pointer:coarse)').matches)navigator.share({files:[f]}).catch(()=>{});else{const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click()}return}
  else if(t.id==='gimp'){$('#gimpf').click();return}
  else return;
  if(dlg.open)draw();if(G)render()});
document.addEventListener('change',async e=>{if(e.target.id!=='gimpf')return;
  try{const j=JSON.parse(await e.target.files[0].text()).games,ok=Object.entries(j).filter(([k,v])=>/^\d+$/.test(k)&&v?.x?.n);if(!ok.length)throw 0;ok.forEach(([k,v])=>GL[k]=v);saveL();render();alert(`Restored ${ok.length} games.`)}catch{alert('That file is not a games backup.')}});
let timer;document.addEventListener('input',e=>{if(e.target.id!=='gq'||!G)return;clearTimeout(timer);timer=setTimeout(()=>{shown=40;results()},150)});
render();if(GU.mode==='play')fetchGames();
})();
